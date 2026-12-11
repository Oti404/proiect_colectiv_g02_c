import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ApiError } from '../../core/api/api.types';
import { AuthService } from '../../core/auth/auth.service';
import { nearestNeighborhood } from '../../core/auth/neighborhoods';
import { ApiPlace, PlaceService } from '../../core/services/place.service';

type PlaceType = ApiPlace['type'];
type PlaceFilter = PlaceType | 'ALL';
const SEARCH_DEBOUNCE_MS = 300;

function placesError(err: unknown): string {
  const error = ApiError.from(err);
  switch (error.code) {
    case 'UNAUTHORIZED':
    case 'INVALID_TOKEN':
    case 'TOKEN_EXPIRED':
      return 'Your session has expired. Please sign in again.';
    case 'NOT_FOUND':
      return 'This place or event is no longer available.';
    case 'NETWORK_ERROR':
      return 'The server cannot be reached. Check your connection and try again.';
    case 'VALIDATION_ERROR':
      return 'Please check the highlighted fields.';
    case 'BAD_REQUEST':
      return 'This event cannot be used to review this place. Choose another event.';
    default:
      return 'Could not load this information. Please try again.';
  }
}

@Component({
  selector: 'app-places-map-page',
  imports: [RouterLink, ReactiveFormsModule, DatePipe, DecimalPipe],
  templateUrl: './places-map-page.html',
})
export class PlacesMapPageComponent {
  private readonly placeService = inject(PlaceService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private debounceTimer?: ReturnType<typeof setTimeout>;
  private context = 0;

  readonly currentUser = this.auth.user;
  private readonly userId = computed(() => this.currentUser()?.id);
  readonly categoryOptions: { value: PlaceFilter; label: string }[] = [
    { value: 'ALL', label: 'All Places' },
    { value: 'PARK', label: 'Parks' },
    { value: 'DOG_PARK', label: 'Dog Parks' },
    { value: 'CAFE', label: 'Dog-Friendly Cafes' },
    { value: 'VET', label: 'Vet Clinics' },
    { value: 'PET_SHOP', label: 'Pet Shops' },
  ];
  readonly activeCategory = signal<PlaceFilter>('ALL');
  readonly searchQuery = signal('');
  readonly debouncedQuery = signal('');
  readonly searchPending = computed(() => this.searchQuery().trim() !== this.debouncedQuery());
  readonly selectedPlaceId = signal<string | null>(null);
  readonly placesResource = rxResource({
    params: () =>
      this.userId()
        ? {
            userId: this.userId(),
            type:
              this.activeCategory() === 'ALL' ? undefined : (this.activeCategory() as PlaceType),
            q: this.debouncedQuery(),
          }
        : undefined,
    stream: ({ params }) => this.placeService.list({ type: params.type, q: params.q }),
  });
  readonly filteredPlaces = computed(() =>
    this.placesResource.hasValue() ? this.placesResource.value() : [],
  );
  readonly activePlaceId = computed(() => {
    const list = this.filteredPlaces();
    return list.find((place) => place.id === this.selectedPlaceId())?.id ?? list[0]?.id;
  });
  readonly detailResource = rxResource({
    params: () =>
      this.userId() && this.activePlaceId()
        ? { userId: this.userId(), placeId: this.activePlaceId()! }
        : undefined,
    stream: ({ params }) => this.placeService.getById(params.placeId),
  });
  readonly selectedPlace = computed(() =>
    this.detailResource.hasValue() && this.detailResource.value().id === this.activePlaceId()
      ? this.detailResource.value()
      : null,
  );
  readonly reviewEventsResource = rxResource({
    params: () => this.userId(),
    stream: () => this.placeService.listReviewEvents(),
  });
  readonly listError = computed(() =>
    this.placesResource.error()
      ? (ApiError.from(this.placesResource.error()).fieldError('q') ??
        placesError(this.placesResource.error()))
      : null,
  );
  readonly detailError = computed(() =>
    this.detailResource.error() ? placesError(this.detailResource.error()) : null,
  );

  private readonly unavailableReviewEvents = signal<string[]>([]);
  readonly reviewEvents = computed(() => {
    const place = this.selectedPlace();
    const userId = this.userId();
    if (!place || !userId || !this.reviewEventsResource.hasValue()) return [];
    const reviewed = new Set(
      place.reviews.filter((review) => review.userId === userId).map((review) => review.eventId),
    );
    const unavailable = new Set(this.unavailableReviewEvents());
    // Use server-provided organizer/RSVP state; the review endpoint remains authoritative.
    return this.reviewEventsResource
      .value()
      .filter(
        (event) =>
          event.placeId === place.id &&
          event.status === 'ACTIVE' &&
          (event.isOrganizer ||
            event.currentUserDogRsvps.some((rsvp) => rsvp.status === 'GOING')) &&
          !reviewed.has(event.id) &&
          !unavailable.has(event.id),
      );
  });
  readonly submitting = signal(false);
  readonly reviewError = signal<string | null>(null);
  readonly reviewSuccess = signal<string | null>(null);
  readonly reviewFieldErrors = signal<Record<string, string>>({});
  readonly reviewForm = this.fb.nonNullable.group({
    eventId: ['', Validators.required],
    rating: [5, [Validators.required, Validators.min(1), Validators.max(5)]],
    tags: [''],
  });

  constructor() {
    effect(() => {
      this.userId();
      untracked(() => this.unavailableReviewEvents.set([]));
    });
    effect(() => {
      this.userId();
      this.activePlaceId();
      untracked(() => {
        this.context++;
        this.submitting.set(false);
        this.reviewForm.reset();
        this.reviewError.set(null);
        this.reviewSuccess.set(null);
        this.reviewFieldErrors.set({});
      });
    });
    effect(() => {
      const events = this.reviewEvents();
      const selectedId = this.reviewForm.controls.eventId.value;
      if (!events.some((event) => event.id === selectedId))
        this.reviewForm.controls.eventId.setValue(events[0]?.id ?? '');
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.debounceTimer));
  }

  setCategory(category: PlaceFilter): void {
    if (this.submitting()) return;
    this.activeCategory.set(category);
  }

  onSearchInput(event: Event): void {
    if (this.submitting()) return;
    const value = (event.target as HTMLInputElement).value.slice(0, 100);
    this.searchQuery.set(value);
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(
      () => this.debouncedQuery.set(value.trim()),
      SEARCH_DEBOUNCE_MS,
    );
  }

  resetFilters(): void {
    if (this.submitting()) return;
    clearTimeout(this.debounceTimer);
    this.searchQuery.set('');
    this.debouncedQuery.set('');
    this.activeCategory.set('ALL');
  }

  selectPlace(placeId: string): void {
    if (!this.submitting() && this.filteredPlaces().some((place) => place.id === placeId))
      this.selectedPlaceId.set(placeId);
  }

  retryPlaces(): void {
    if (!this.submitting()) this.placesResource.reload();
  }
  retryDetails(): void {
    if (!this.submitting()) this.detailResource.reload();
  }
  retryReviewEvents(): void {
    if (!this.submitting()) this.reviewEventsResource.reload();
  }

  onSubmitReview(): void {
    const placeId = this.activePlaceId();
    const userId = this.userId();
    if (
      !placeId ||
      !userId ||
      !this.selectedPlace() ||
      this.submitting() ||
      this.searchPending() ||
      this.placesResource.isLoading() ||
      this.detailResource.isLoading() ||
      this.reviewEventsResource.isLoading()
    )
      return;
    const raw = this.reviewForm.getRawValue();
    const tags = raw.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
    const fields: Record<string, string> = {};
    if (!this.reviewEvents().some((event) => event.id === raw.eventId))
      fields['eventId'] = 'Choose an event you organized or attended at this place.';
    if (!Number.isInteger(raw.rating) || raw.rating < 1 || raw.rating > 5)
      fields['rating'] = 'Choose a whole number from 1 to 5.';
    if (tags.length > 10 || tags.some((tag) => tag.length > 50))
      fields['tags'] = 'Use up to 10 tags, each at most 50 characters.';
    this.reviewFieldErrors.set(fields);
    this.reviewError.set(null);
    this.reviewSuccess.set(null);
    if (Object.keys(fields).length) {
      this.reviewForm.markAllAsTouched();
      return;
    }
    clearTimeout(this.debounceTimer);
    const context = this.context;
    const isCurrent = () =>
      context === this.context && userId === this.userId() && placeId === this.activePlaceId();
    this.submitting.set(true);
    this.placeService
      .createReview(placeId, { eventId: raw.eventId, rating: raw.rating, tags })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (isCurrent()) this.submitting.set(false);
        }),
      )
      .subscribe({
        next: () => {
          if (!isCurrent()) return;
          this.unavailableReviewEvents.update((ids) => [...ids, raw.eventId]);
          this.reviewSuccess.set('Your review has been submitted.');
          this.reviewForm.reset();
          // Both ratings and review counts come from fresh backend responses.
          this.detailResource.reload();
          this.placesResource.reload();
        },
        error: (err: unknown) => {
          if (!isCurrent()) return;
          const error = ApiError.from(err);
          this.reviewFieldErrors.set(
            Object.fromEntries(
              ['eventId', 'rating', 'tags'].flatMap((field) =>
                error.fieldError(field) ? [[field, error.fieldError(field)!]] : [],
              ),
            ),
          );
          if (error.status === 403 || error.code === 'FORBIDDEN') {
            this.unavailableReviewEvents.update((ids) => [...ids, raw.eventId]);
            this.reviewError.set('You are not eligible to review this place for that event.');
          } else if (error.status === 409 || error.code === 'CONFLICT') {
            this.unavailableReviewEvents.update((ids) => [...ids, raw.eventId]);
            this.reviewError.set('You have already reviewed this place for that event.');
          } else this.reviewError.set(placesError(error));
        },
      });
  }

  getDirectionsUrl(place: ApiPlace): string {
    return this.placeService.getExternalDirectionsUrl(place);
  }
  neighborhood(place: ApiPlace): string {
    return nearestNeighborhood(place.latitude, place.longitude);
  }
  formatPlaceType(type: PlaceType): string {
    return {
      PARK: 'Park',
      DOG_PARK: 'Dog Park',
      CAFE: 'Dog-Friendly Cafe',
      VET: 'Vet Clinic',
      PET_SHOP: 'Pet Shop',
    }[type];
  }
}

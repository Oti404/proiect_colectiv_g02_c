import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ApiError, ApiModel } from '../../core/api/api.types';
import { AuthService } from '../../core/auth/auth.service';
import { nearestNeighborhood } from '../../core/auth/neighborhoods';
import { EventDraft, EventPatch, EventService } from '../../core/services/event.service';
import { UserService } from '../../core/services/user.service';
import { eventError } from './event-api-errors';
import { EventOwnerPickerComponent } from './event-owner-picker';

function dateTimeLocal(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

@Component({
  selector: 'app-event-form-page',
  imports: [ReactiveFormsModule, RouterLink, EventOwnerPickerComponent],
  templateUrl: './event-form-page.html',
})
export class EventFormPageComponent {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly users = inject(UserService);
  private readonly destroyRef = inject(DestroyRef);
  private context = 0;
  readonly id = input<string>();
  readonly inviteUserId = input<string>();
  readonly type = input<string>();
  readonly visibility = input<string>();
  readonly placeId = input<string>();
  readonly isEditMode = computed(() => !!this.id());
  readonly editResource = rxResource({
    params: () =>
      this.auth.user() && this.id() ? { userId: this.auth.user()!.id, id: this.id()! } : undefined,
    stream: ({ params }) => this.events.getById(params.id),
  });
  readonly profileResource = rxResource({
    params: () => this.auth.user()?.id,
    stream: ({ params }) => this.users.getPublicProfile(params),
  });
  readonly placesResource = rxResource({
    params: () => this.auth.user()?.id,
    stream: () => this.events.listPlaces(),
  });
  readonly myDogs = computed(() =>
    this.profileResource.hasValue() ? this.profileResource.value().dogs : [],
  );
  readonly places = computed(() =>
    this.placesResource.hasValue() ? this.placesResource.value() : [],
  );
  readonly editingEvent = computed(() =>
    this.editResource.hasValue() ? this.editResource.value() : null,
  );
  readonly unauthorizedEdit = computed(
    () =>
      !!this.editingEvent() &&
      (!this.editingEvent()!.isOrganizer || this.editingEvent()!.status === 'CANCELLED'),
  );
  readonly loadError = computed(() =>
    this.editResource.error() ? eventError(this.editResource.error()) : null,
  );
  readonly selectedInviteUserIds = signal<string[]>([]);
  readonly selectedGoingDogIds = signal<string[]>([]);
  readonly ownersReady = signal(true);
  readonly currentVisibility = signal<EventDraft['visibility']>('PUBLIC');
  readonly formError = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string>>({});
  readonly submitting = signal(false);
  readonly eventForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(150)]],
    description: ['', Validators.maxLength(2000)],
    type: ['GROUP_WALK' as EventDraft['type'], Validators.required],
    visibility: ['PUBLIC' as EventDraft['visibility'], Validators.required],
    startsAt: ['', Validators.required],
    endsAt: ['', Validators.required],
    maxParticipants: this.fb.control<number | null>(null),
    placeId: [''],
    locationText: ['', Validators.maxLength(300)],
  });
  constructor() {
    effect(() => {
      this.auth.user()?.id;
      this.id();
      this.inviteUserId();
      this.type();
      this.visibility();
      this.placeId();
      untracked(() => {
        this.context++;
        this.submitting.set(false);
        this.formError.set(null);
        this.fieldErrors.set({});
        this.selectedInviteUserIds.set([]);
        this.selectedGoingDogIds.set([]);
        const visibility =
          this.visibility() === 'PRIVATE' || this.visibility() === 'PUBLIC'
            ? (this.visibility() as EventDraft['visibility'])
            : this.inviteUserId()
              ? 'PRIVATE'
              : 'PUBLIC';
        const type = ['PLAYDATE', 'GROUP_WALK', 'BREED_MEETUP'].includes(this.type() ?? '')
          ? (this.type() as EventDraft['type'])
          : visibility === 'PRIVATE'
            ? 'PLAYDATE'
            : 'GROUP_WALK';
        const start = new Date();
        start.setDate(start.getDate() + 1);
        start.setHours(16, 0, 0, 0);
        this.currentVisibility.set(visibility);
        this.eventForm.reset({
          title: visibility === 'PRIVATE' ? 'Afternoon Playdate' : '',
          description: '',
          visibility,
          type,
          startsAt: dateTimeLocal(start),
          endsAt: dateTimeLocal(new Date(start.getTime() + 5400000)),
          maxParticipants: visibility === 'PRIVATE' ? 4 : 8,
          placeId: visibility === 'PUBLIC' ? (this.placeId() ?? '') : '',
          locationText: '',
        });
      });
    });
    effect(() => {
      const event = this.editingEvent();
      if (!event) return;
      untracked(() => {
        this.currentVisibility.set(event.visibility);
        this.eventForm.patchValue({
          title: event.title,
          description: event.description ?? '',
          type: event.type,
          visibility: event.visibility,
          startsAt: dateTimeLocal(new Date(event.startsAt)),
          endsAt: dateTimeLocal(new Date(event.endsAt)),
          maxParticipants: event.maxParticipants,
          placeId: event.placeId ?? '',
          locationText: event.locationText ?? '',
        });
      });
    });
    effect(() => {
      const dogs = this.myDogs();
      const edit = this.isEditMode();
      untracked(() => {
        if (!edit) this.selectedGoingDogIds.set(dogs[0] ? [dogs[0].id] : []);
      });
    });
  }
  onVisibilityChange(): void {
    this.currentVisibility.set(this.eventForm.controls.visibility.value);
    if (this.currentVisibility() === 'PRIVATE') this.eventForm.controls.placeId.setValue('');
  }
  isDogSelected(dogId: string): boolean {
    return this.selectedGoingDogIds().includes(dogId);
  }
  toggleMyDog(dogId: string): void {
    if (!this.submitting())
      this.selectedGoingDogIds.update((ids) =>
        ids.includes(dogId) ? ids.filter((id) => id !== dogId) : [...ids, dogId],
      );
  }
  onSubmit(): void {
    const userId = this.auth.user()?.id;
    if (
      !userId ||
      this.submitting() ||
      (!this.isEditMode() && this.profileResource.isLoading()) ||
      (!!this.eventForm.controls.placeId.value && this.placesResource.isLoading()) ||
      (this.isEditMode() &&
        (!this.editingEvent()?.isOrganizer ||
          this.editResource.isLoading() ||
          this.unauthorizedEdit())) ||
      (!this.isEditMode() && !this.ownersReady())
    )
      return;
    const raw = this.eventForm.getRawValue();
    const visibility = this.isEditMode() ? this.editingEvent()!.visibility : raw.visibility;
    const capacity = raw.maxParticipants;
    const start = Date.parse(raw.startsAt),
      end = Date.parse(raw.endsAt);
    const fields: Record<string, string> = {};
    if (!raw.title.trim() || raw.title.trim().length > 150)
      fields['title'] = 'Enter a title of 1–150 characters.';
    if (raw.description.trim().length > 2000)
      fields['description'] = 'Description must be at most 2000 characters.';
    if (!Number.isFinite(start)) fields['startsAt'] = 'Choose a valid start date and time.';
    if (!Number.isFinite(end) || end <= start)
      fields['endsAt'] = 'End time must be later than start time.';
    if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 500))
      fields['maxParticipants'] = 'Capacity must be a whole number from 1 to 500.';
    if (raw.locationText.trim().length > 300)
      fields['locationText'] = 'Location must be at most 300 characters.';
    if (visibility === 'PRIVATE' && !raw.locationText.trim())
      fields['locationText'] = 'Private events require a location description.';
    if (visibility === 'PUBLIC' && !raw.placeId && !raw.locationText.trim())
      fields['placeId'] = 'Choose a place or enter a location description.';
    if (
      visibility === 'PUBLIC' &&
      raw.placeId &&
      !this.places().some((place) => place.id === raw.placeId)
    )
      fields['placeId'] = 'Choose an available place.';
    if (
      !this.isEditMode() &&
      this.selectedGoingDogIds().some((id) => !this.myDogs().some((dog) => dog.id === id))
    )
      fields['organizerGoingDogIds'] = 'Choose only your available dogs.';
    if (!this.isEditMode() && capacity !== null && this.selectedGoingDogIds().length > capacity)
      fields['organizerGoingDogIds'] = 'Selected dogs exceed the requested capacity.';
    this.fieldErrors.set(fields);
    this.formError.set(null);
    if (Object.keys(fields).length) {
      this.eventForm.markAllAsTouched();
      return;
    }
    const patch: EventPatch = {
      title: raw.title.trim(),
      description: raw.description.trim() || null,
      type: raw.type,
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(end).toISOString(),
      maxParticipants: capacity,
      placeId: visibility === 'PUBLIC' ? raw.placeId || null : null,
      locationText: raw.locationText.trim() || null,
    };
    const request = this.id()
      ? this.events.updateEvent(this.id()!, patch)
      : this.events.createEvent({
          ...patch,
          title: patch.title!,
          type: raw.type,
          visibility,
          startsAt: patch.startsAt!,
          endsAt: patch.endsAt!,
          invitedUserIds: this.selectedInviteUserIds(),
          organizerGoingDogIds: this.selectedGoingDogIds(),
        });
    const context = this.context;
    const isCurrent = () => context === this.context && userId === this.auth.user()?.id;
    this.submitting.set(true);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (isCurrent()) this.submitting.set(false);
        }),
      )
      .subscribe({
        next: (event) => {
          if (isCurrent()) void this.router.navigate(['/events', event.id]);
        },
        error: (err: unknown) => {
          if (!isCurrent()) return;
          const error = ApiError.from(err);
          const fields = [...Object.keys(raw), 'invitedUserIds', 'organizerGoingDogIds'];
          this.fieldErrors.set(
            Object.fromEntries(
              fields.flatMap((field) =>
                error.fieldError(field) ? [[field, error.fieldError(field)!]] : [],
              ),
            ),
          );
          this.formError.set(eventError(error));
        },
      });
  }
  neighborhood(place: ApiModel<'Place'>): string {
    return nearestNeighborhood(place.latitude, place.longitude);
  }
}

import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { EventFormPageComponent } from '../../features/events/event-form-page';
import { PlacesMapPageComponent } from '../../features/places/places-map-page';
import { authInterceptor } from '../api/auth.interceptor';
import { ApiError, ApiModel } from '../api/api.types';
import { AuthService, AuthUser } from '../auth/auth.service';
import { ApiPlace, ApiPlaceDetail, ApiPlaceReview, PlaceService } from './place.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const PLACE_ID = '33333333-3333-4333-8333-333333333333';
const SECOND_PLACE_ID = '44444444-4444-4444-8444-444444444444';
const EVENT_ID = '55555555-5555-4555-8555-555555555555';
const SECOND_EVENT_ID = '66666666-6666-4666-8666-666666666666';
const DOG_ID = '77777777-7777-4777-8777-777777777777';
const DATE = '2026-12-01T10:00:00.000Z';
const user: AuthUser = {
  id: USER_ID,
  email: 'ana.pop@demo.dogapp',
  emailVerified: true,
  firstName: 'Ana',
  lastName: 'Pop',
  avatarUrl: null,
  bio: null,
  approxLatitude: 46.77,
  approxLongitude: 23.59,
  consentAt: DATE,
  createdAt: DATE,
  updatedAt: DATE,
};
const place = (patch: Partial<ApiPlace> = {}): ApiPlace => ({
  id: PLACE_ID,
  name: 'Central Park',
  latitude: 46.77,
  longitude: 23.59,
  address: 'Park Avenue',
  phone: null,
  website: null,
  openingHours: '08:00–22:00',
  type: 'PARK',
  source: 'OSM',
  osmId: 'way/123',
  createdAt: DATE,
  updatedAt: DATE,
  reviewCount: 0,
  averageRating: null,
  ...patch,
});
const secondPlace = place({ id: SECOND_PLACE_ID, name: 'Vet Clinic', type: 'VET' });
const detail = (patch: Partial<ApiPlaceDetail> = {}): ApiPlaceDetail => ({
  ...place(),
  reviews: [],
  ...patch,
});
const review = (patch: Partial<ApiPlaceReview> = {}): ApiPlaceReview => ({
  id: OTHER_ID,
  placeId: PLACE_ID,
  eventId: EVENT_ID,
  userId: OTHER_ID,
  rating: 4,
  tags: ['Shaded', 'Water'],
  createdAt: DATE,
  user: { id: OTHER_ID, firstName: 'Elena', lastName: 'Rusu', avatarUrl: null },
  ...patch,
});
const rsvp = (patch: Partial<ApiModel<'EventDogRsvp'>> = {}): ApiModel<'EventDogRsvp'> => ({
  id: DOG_ID,
  eventId: EVENT_ID,
  userId: USER_ID,
  dogId: DOG_ID,
  status: 'GOING',
  createdAt: DATE,
  updatedAt: DATE,
  ...patch,
});
const event = (patch: Partial<ApiModel<'Event'>> = {}): ApiModel<'Event'> => ({
  id: EVENT_ID,
  title: 'Park walk',
  description: null,
  type: 'GROUP_WALK',
  visibility: 'PUBLIC',
  status: 'ACTIVE',
  organizerId: USER_ID,
  organizer: user,
  placeId: PLACE_ID,
  place: place(),
  locationText: null,
  startsAt: DATE,
  endsAt: '2026-12-01T12:00:00.000Z',
  maxParticipants: 5,
  createdAt: DATE,
  updatedAt: DATE,
  participants: [],
  invitations: [],
  goingDogsCount: 0,
  isFull: false,
  isOrganizer: true,
  currentUserInvitation: null,
  currentUserDogRsvps: [],
  ...patch,
});

describe('Places (API)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<PlacesMapPageComponent> | undefined;
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });
  afterEach(() => {
    vi.useRealTimers();
    fixture?.destroy();
    fixture = undefined;
    http.verify();
    localStorage.clear();
  });

  async function signIn(account = user): Promise<void> {
    const login = firstValueFrom(TestBed.inject(AuthService).login(account.email, 'pass1'));
    http.expectOne('/api/auth/login').flush({ data: { token: 'session-token', user: account } });
    await login;
  }
  async function render(): Promise<void> {
    await Promise.resolve();
    TestBed.tick();
    await Promise.resolve();
    TestBed.tick();
  }
  async function settle(): Promise<void> {
    await fixture?.whenStable();
    fixture?.detectChanges();
  }
  async function openPlaces(
    items = [place(), secondPlace],
    events = [event()],
    firstDetail = detail(),
  ): Promise<PlacesMapPageComponent> {
    await signIn();
    fixture = TestBed.createComponent(PlacesMapPageComponent);
    TestBed.tick();
    http.expectOne('/api/events?tab=ALL').flush({ data: events });
    http.expectOne('/api/places').flush({ data: items });
    await render();
    if (items.length) http.expectOne('/api/places/' + items[0]!.id).flush({ data: firstDetail });
    await settle();
    return fixture.componentInstance;
  }
  function reject(url: string, status = 403, code = 'FORBIDDEN', details?: unknown): void {
    http
      .expectOne(url)
      .flush(
        { error: { code, message: 'Backend error', details } },
        { status, statusText: 'Error' },
      );
  }

  describe('PlaceService', () => {
    it('sends authenticated category/search filters and returns generated Place models', async () => {
      await signIn();
      const result = firstValueFrom(
        TestBed.inject(PlaceService).list({ type: 'PARK', q: 'Central' }),
      );
      const req = http.expectOne('/api/places?type=PARK&q=Central');
      expect(req.request.method).toBe('GET');
      expect(req.request.headers.get('Authorization')).toBe('Bearer session-token');
      req.flush({ data: [place()] });
      expect(await result).toEqual([place()]);
    });
    it('omits empty filters rather than sending ALL to the API', async () => {
      const result = firstValueFrom(TestBed.inject(PlaceService).list({ q: '', type: undefined }));
      http.expectOne('/api/places').flush({ data: [] });
      expect(await result).toEqual([]);
    });
    it('retrieves a detail with reviews by real UUID', async () => {
      const result = firstValueFrom(TestBed.inject(PlaceService).getById(PLACE_ID));
      const req = http.expectOne('/api/places/' + PLACE_ID);
      expect(req.request.method).toBe('GET');
      req.flush({ data: detail({ reviews: [review()], reviewCount: 1, averageRating: 4 }) });
      expect((await result).reviews).toEqual([review()]);
    });
    it('submits the confirmed event/rating/tags review payload', async () => {
      const draft = { eventId: EVENT_ID, rating: 4, tags: ['Shaded'] };
      const result = firstValueFrom(TestBed.inject(PlaceService).createReview(PLACE_ID, draft));
      const req = http.expectOne(`/api/places/${PLACE_ID}/reviews`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(draft);
      req.flush({ data: review() });
      expect(await result).toEqual(review());
    });
    it('reads real event context for reviews through ApiService', async () => {
      const result = firstValueFrom(TestBed.inject(PlaceService).listReviewEvents());
      http.expectOne('/api/events?tab=ALL').flush({ data: [event()] });
      expect(await result).toEqual([event()]);
    });
    it('preserves API permission, duplicate and validation errors', async () => {
      const service = TestBed.inject(PlaceService);
      for (const [status, code] of [
        [403, 'FORBIDDEN'],
        [409, 'CONFLICT'],
        [400, 'VALIDATION_ERROR'],
      ] as const) {
        const result = firstValueFrom(
          service.createReview(PLACE_ID, { eventId: EVENT_ID, rating: 4 }),
        ).catch((error) => error);
        reject(`/api/places/${PLACE_ID}/reviews`, status, code, [
          { path: 'rating', message: 'Invalid rating' },
        ]);
        const error = await result;
        expect(error).toBeInstanceOf(ApiError);
        expect(error.status).toBe(status);
        expect(error.code).toBe(code);
        if (status === 400) expect(error.fieldError('rating')).toBe('Invalid rating');
      }
    });
  });

  describe('PlacesMapPageComponent', () => {
    it('shows loading before the actual places response and displays backend details/reviews', async () => {
      await signIn();
      fixture = TestBed.createComponent(PlacesMapPageComponent);
      TestBed.tick();
      expect(fixture.nativeElement.textContent).toContain('Loading places');
      expect(fixture.nativeElement.textContent).not.toContain('No Matching Places');
      http.expectOne('/api/events?tab=ALL').flush({ data: [] });
      http.expectOne('/api/places').flush({ data: [place()] });
      await render();
      expect(fixture.nativeElement.textContent).toContain('Loading place details');
      http
        .expectOne('/api/places/' + PLACE_ID)
        .flush({ data: detail({ reviews: [review()], reviewCount: 1, averageRating: 4 }) });
      await settle();
      const html = fixture.nativeElement as HTMLElement;
      expect(html.textContent).toContain('Central Park');
      expect(html.textContent).toContain('Park Avenue');
      expect(html.textContent).toContain('Elena Rusu');
      expect(html.textContent).toContain('Shaded');
      expect(html.textContent).toContain('4.0 / 5');
      expect(html.textContent).not.toContain('Offline Directory Mode');
    });

    it('shows a real empty state and does not request fake details', async () => {
      await openPlaces([], []);
      expect(fixture!.nativeElement.textContent).toContain('No Matching Places');
      http.expectNone((req) => req.url.startsWith('/api/places/'));
    });

    it('filters categories on the server and selects an available result', async () => {
      const page = await openPlaces();
      page.setCategory('VET');
      TestBed.tick();
      http.expectOne('/api/places?type=VET').flush({ data: [secondPlace] });
      await render();
      http.expectOne('/api/places/' + SECOND_PLACE_ID).flush({ data: detail({ ...secondPlace }) });
      await settle();
      expect(page.filteredPlaces()).toEqual([secondPlace]);
      expect(page.selectedPlace()?.id).toBe(SECOND_PLACE_ID);
    });

    it('debounces trimmed search text, combines filters and resets without sending ALL', async () => {
      const page = await openPlaces();
      vi.useFakeTimers();
      page.setCategory('PARK');
      TestBed.tick();
      http.expectOne('/api/places?type=PARK').flush({ data: [place()] });
      await render();
      // Changing filter params cancels/restarts selection only if the resulting place ID changes.
      http
        .match((req) => req.url === '/api/places/' + PLACE_ID)
        .forEach((req) => req.flush({ data: detail() }));
      page.onSearchInput({ target: { value: 'Cent' } } as unknown as Event);
      page.onSearchInput({ target: { value: ' Central ' } } as unknown as Event);
      page.onSubmitReview();
      http.expectNone((req) => req.method === 'POST');
      vi.advanceTimersByTime(299);
      TestBed.tick();
      http.expectNone((req) => req.url === '/api/places');
      vi.advanceTimersByTime(1);
      TestBed.tick();
      http.expectOne('/api/places?type=PARK&q=Central').flush({ data: [] });
      vi.useRealTimers();
      await settle();
      page.resetFilters();
      TestBed.tick();
      http.expectOne('/api/places').flush({ data: [] });
      await settle();
      expect(page.searchQuery()).toBe('');
      expect(page.activeCategory()).toBe('ALL');
    });

    it('cancels stale category requests and ignores the earlier result', async () => {
      const page = await openPlaces();
      page.setCategory('PARK');
      TestBed.tick();
      const stale = http.expectOne('/api/places?type=PARK');
      page.setCategory('VET');
      TestBed.tick();
      expect(stale.cancelled).toBe(true);
      http.expectOne('/api/places?type=VET').flush({ data: [secondPlace] });
      await render();
      http.expectOne('/api/places/' + SECOND_PLACE_ID).flush({ data: detail({ ...secondPlace }) });
      await settle();
      expect(page.selectedPlace()?.name).toBe('Vet Clinic');
    });

    it('loads selected detail independently and cancels a stale detail request', async () => {
      await signIn();
      fixture = TestBed.createComponent(PlacesMapPageComponent);
      TestBed.tick();
      http.expectOne('/api/events?tab=ALL').flush({ data: [] });
      http.expectOne('/api/places').flush({ data: [place(), secondPlace] });
      await render();
      const stale = http.expectOne('/api/places/' + PLACE_ID);
      fixture.componentInstance.selectPlace(SECOND_PLACE_ID);
      TestBed.tick();
      expect(stale.cancelled).toBe(true);
      http.expectOne('/api/places/' + SECOND_PLACE_ID).flush({ data: detail({ ...secondPlace }) });
      await settle();
      expect(fixture.componentInstance.selectedPlace()?.id).toBe(SECOND_PLACE_ID);
    });

    it('offers retry on list errors without showing a false empty state', async () => {
      await signIn();
      fixture = TestBed.createComponent(PlacesMapPageComponent);
      TestBed.tick();
      http.expectOne('/api/events?tab=ALL').flush({ data: [] });
      reject('/api/places', 500, 'INTERNAL_ERROR');
      await settle();
      expect(fixture.nativeElement.textContent).toContain('Retry places');
      expect(fixture.nativeElement.textContent).not.toContain('No Matching Places');
      fixture.componentInstance.retryPlaces();
      TestBed.tick();
      http.expectOne('/api/places').flush({ data: [] });
      await settle();
      expect(fixture.nativeElement.textContent).toContain('No Matching Places');
    });

    it('shows 404 detail errors and retries without losing the list', async () => {
      const page = await openPlaces();
      page.selectPlace(SECOND_PLACE_ID);
      TestBed.tick();
      reject('/api/places/' + SECOND_PLACE_ID, 404, 'NOT_FOUND');
      await settle();
      expect(fixture!.nativeElement.textContent).toContain('no longer available');
      expect(page.filteredPlaces().length).toBe(2);
      page.retryDetails();
      TestBed.tick();
      http.expectOne('/api/places/' + SECOND_PLACE_ID).flush({ data: detail({ ...secondPlace }) });
      await settle();
      expect(page.selectedPlace()?.name).toBe('Vet Clinic');
    });

    it('preserves Create Event Here query params with a server-generated UUID and directions', async () => {
      const page = await openPlaces();
      const html = fixture!.nativeElement as HTMLElement;
      const link = [...html.querySelectorAll('a')].find((a) =>
        a.textContent?.includes('Create Event Here'),
      )!;
      const url = new URL(link.href);
      expect(url.pathname).toBe('/events/new');
      expect(url.searchParams.get('placeId')).toBe(PLACE_ID);
      expect(url.searchParams.get('type')).toBe('GROUP_WALK');
      expect(url.searchParams.get('visibility')).toBe('PUBLIC');
      const eventForm = TestBed.createComponent(EventFormPageComponent);
      eventForm.componentRef.setInput('placeId', url.searchParams.get('placeId'));
      eventForm.componentRef.setInput('type', url.searchParams.get('type'));
      eventForm.componentRef.setInput('visibility', url.searchParams.get('visibility'));
      // The event form loads its own context from the API (my dogs, places, invite
      // candidates, invitations badge); some requests start only after others resolve.
      for (let round = 0; round < 3; round++) {
        TestBed.tick();
        await Promise.resolve();
        http
          .match((req) => req.url === '/api/users/' + USER_ID)
          .forEach((req) => req.flush({ data: { ...user, dogs: [] } }));
        http.match('/api/places').forEach((req) => req.flush({ data: [place()] }));
        http
          .match((req) => req.url === '/api/search/dogs')
          .forEach((req) => req.flush({ data: [], meta: { page: 1, totalPages: 0 } }));
        http
          .match((req) => req.url === '/api/events' && req.params.get('tab') === 'INVITATIONS')
          .forEach((req) => req.flush({ data: [] }));
      }
      await eventForm.whenStable();
      expect(eventForm.componentInstance.eventForm.controls.placeId.value).toBe(PLACE_ID);
      expect(eventForm.componentInstance.eventForm.controls.type.value).toBe('GROUP_WALK');
      expect(eventForm.componentInstance.eventForm.controls.visibility.value).toBe('PUBLIC');
      eventForm.destroy();
      expect(page.getDirectionsUrl(place())).toBe(
        'https://www.google.com/maps/dir/?api=1&destination=46.77,23.59',
      );
    });

    it('offers only real organized/GOING events here, excluding cancelled and reviewed events', async () => {
      const going = event({
        id: SECOND_EVENT_ID,
        isOrganizer: false,
        currentUserDogRsvps: [rsvp()],
      });
      const page = await openPlaces(
        [place()],
        [
          event(),
          going,
          event({ id: DOG_ID, status: 'CANCELLED' }),
          event({ id: OTHER_ID, placeId: SECOND_PLACE_ID }),
          event({
            id: USER_ID,
            isOrganizer: false,
            currentUserDogRsvps: [rsvp({ status: 'MAYBE' })],
          }),
        ],
        detail({ reviews: [review({ userId: USER_ID })] }),
      );
      expect(page.reviewEvents().map((event) => event.id)).toEqual([SECOND_EVENT_ID]);
      expect(page.reviewForm.controls.eventId.value).toBe(SECOND_EVENT_ID);
    });

    it('hides review submission when server event context has no qualifying participation', async () => {
      const page = await openPlaces(
        [place()],
        [event({ isOrganizer: false, currentUserDogRsvps: [] })],
      );
      expect(page.reviewEvents()).toEqual([]);
      expect(fixture!.nativeElement.textContent).not.toContain('Submit Review');
      page.onSubmitReview();
      http.expectNone((req) => req.method === 'POST');
    });

    it('validates event selection, integer rating, tag length and count', async () => {
      const page = await openPlaces();
      page.reviewForm.setValue({ eventId: 'mock-event', rating: 2.5, tags: 'x'.repeat(51) });
      page.onSubmitReview();
      expect(Object.keys(page.reviewFieldErrors()).sort()).toEqual(['eventId', 'rating', 'tags']);
      page.reviewForm.setValue({
        eventId: EVENT_ID,
        rating: 5,
        tags: Array(11).fill('tag').join(','),
      });
      page.onSubmitReview();
      expect(page.reviewFieldErrors()['tags']).toContain('up to 10');
      http.expectNone((req) => req.method === 'POST');
    });

    it('submits once with trimmed tags and reloads server ratings/reviews', async () => {
      const page = await openPlaces();
      page.reviewForm.setValue({ eventId: EVENT_ID, rating: 4, tags: ' Shaded, Water, ' });
      page.onSubmitReview();
      page.onSubmitReview();
      page.selectPlace(SECOND_PLACE_ID);
      page.setCategory('VET');
      expect(page.submitting()).toBe(true);
      expect(page.activePlaceId()).toBe(PLACE_ID);
      const req = http.expectOne(`/api/places/${PLACE_ID}/reviews`);
      expect(req.request.body).toEqual({ eventId: EVENT_ID, rating: 4, tags: ['Shaded', 'Water'] });
      req.flush({ data: review({ userId: USER_ID }) });
      TestBed.tick();
      http
        .expectOne('/api/places')
        .flush({ data: [place({ reviewCount: 9, averageRating: 4.7 }), secondPlace] });
      await render();
      http.expectOne('/api/places/' + PLACE_ID).flush({
        data: detail({
          reviews: [review({ userId: USER_ID })],
          reviewCount: 9,
          averageRating: 4.7,
        }),
      });
      await settle();
      expect(page.selectedPlace()?.reviewCount).toBe(9);
      expect(page.selectedPlace()?.averageRating).toBe(4.7);
      expect(page.reviewSuccess()).toContain('submitted');
      expect(page.reviewEvents()).toEqual([]);
      expect(page.submitting()).toBe(false);
    });

    it('removes an explicitly forbidden event and hides the review action', async () => {
      const page = await openPlaces();
      page.onSubmitReview();
      reject(`/api/places/${PLACE_ID}/reviews`);
      await settle();
      expect(page.reviewError()).toContain('not eligible');
      expect(page.reviewEvents()).toEqual([]);
      expect(fixture!.nativeElement.textContent).not.toContain('Submit Review');
      page.reviewForm.controls.eventId.setValue(EVENT_ID);
      page.onSubmitReview();
      http.expectNone((req) => req.method === 'POST');
    });

    it('handles a duplicate review and still allows another eligible event', async () => {
      const page = await openPlaces([place()], [event(), event({ id: SECOND_EVENT_ID })]);
      page.onSubmitReview();
      reject(`/api/places/${PLACE_ID}/reviews`, 409, 'CONFLICT');
      await settle();
      expect(page.reviewError()).toContain('already reviewed');
      expect(page.reviewEvents().map((event) => event.id)).toEqual([SECOND_EVENT_ID]);
      expect(page.reviewForm.controls.eventId.value).toBe(SECOND_EVENT_ID);
    });

    it('shows API field errors while preserving a failed review draft for retry', async () => {
      const page = await openPlaces();
      page.reviewForm.controls.tags.setValue('Fenced');
      page.onSubmitReview();
      reject(`/api/places/${PLACE_ID}/reviews`, 400, 'VALIDATION_ERROR', [
        { path: 'rating', message: 'Invalid rating' },
      ]);
      await settle();
      expect(page.reviewFieldErrors()['rating']).toBe('Invalid rating');
      expect(page.reviewForm.controls.tags.value).toBe('Fenced');
      expect(page.submitting()).toBe(false);
      page.onSubmitReview();
      reject(`/api/places/${PLACE_ID}/reviews`, 500, 'INTERNAL_ERROR');
      await settle();
      expect(page.reviewEvents().length).toBe(1);
    });

    it('keeps details usable when event loading fails and allows retry', async () => {
      await signIn();
      fixture = TestBed.createComponent(PlacesMapPageComponent);
      TestBed.tick();
      reject('/api/events?tab=ALL', 500, 'INTERNAL_ERROR');
      http.expectOne('/api/places').flush({ data: [place()] });
      await render();
      http.expectOne('/api/places/' + PLACE_ID).flush({ data: detail() });
      await settle();
      expect(fixture.componentInstance.selectedPlace()?.name).toBe('Central Park');
      expect(fixture.nativeElement.textContent).toContain('Retry review events');
      expect(fixture.nativeElement.textContent).not.toContain('Submit Review');
      fixture.componentInstance.retryReviewEvents();
      TestBed.tick();
      http.expectOne('/api/events?tab=ALL').flush({ data: [event()] });
      await settle();
      expect(fixture.componentInstance.reviewEvents().length).toBe(1);
    });

    it('reloads details and reviews from the API on a new page instance', async () => {
      await openPlaces();
      fixture!.destroy();
      fixture = TestBed.createComponent(PlacesMapPageComponent);
      TestBed.tick();
      http.expectOne('/api/events?tab=ALL').flush({ data: [] });
      http.expectOne('/api/places').flush({ data: [place()] });
      await render();
      http.expectOne('/api/places/' + PLACE_ID).flush({ data: detail({ reviews: [review()] }) });
      await settle();
      expect(fixture.componentInstance.selectedPlace()?.reviews).toEqual([review()]);
    });

    it('does not request data or submit reviews without a real session', () => {
      fixture = TestBed.createComponent(PlacesMapPageComponent);
      TestBed.tick();
      fixture.componentInstance.onSubmitReview();
      http.expectNone(() => true);
      expect(fixture.nativeElement.textContent).toContain('Please sign in');
    });

    it('isolates review responses and participation when the account changes', async () => {
      const page = await openPlaces();
      page.onSubmitReview();
      const pending = http.expectOne(`/api/places/${PLACE_ID}/reviews`);
      await signIn({ ...user, id: OTHER_ID, email: 'elena.rusu@demo.dogapp' });
      TestBed.tick();
      http.expectOne('/api/events?tab=ALL').flush({ data: [] });
      http.expectOne('/api/places').flush({ data: [place()] });
      await render();
      http.expectOne('/api/places/' + PLACE_ID).flush({ data: detail() });
      pending.flush({ data: review() });
      await settle();
      expect(page.reviewSuccess()).toBeNull();
      expect(page.reviewEvents()).toEqual([]);
      expect(page.submitting()).toBe(false);
    });

    it('ends an expired session through the shared interceptor', async () => {
      const page = await openPlaces();
      page.onSubmitReview();
      reject(`/api/places/${PLACE_ID}/reviews`, 401, 'TOKEN_EXPIRED');
      await settle();
      expect(TestBed.inject(AuthService).user()).toBeNull();
      expect(page.selectedPlace()).toBeNull();
      expect(page.reviewEvents()).toEqual([]);
    });

    it('cancels a pending submission on page destruction', async () => {
      const page = await openPlaces();
      page.onSubmitReview();
      const req = http.expectOne(`/api/places/${PLACE_ID}/reviews`);
      fixture!.destroy();
      fixture = undefined;
      expect(req.cancelled).toBe(true);
    });
  });
});

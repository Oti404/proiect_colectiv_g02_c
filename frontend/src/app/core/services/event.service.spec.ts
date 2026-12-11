import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { EventDetailPageComponent } from '../../features/events/event-detail-page';
import { EventFormPageComponent } from '../../features/events/event-form-page';
import { EventOwnerPickerComponent } from '../../features/events/event-owner-picker';
import { EventsPageComponent } from '../../features/events/events-page';
import { authInterceptor } from '../api/auth.interceptor';
import { ApiError, ApiModel } from '../api/api.types';
import { AuthService, AuthUser } from '../auth/auth.service';
import { ApiEvent, EventService, EventsTab, INVITATIONS_POLL_MS } from './event.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const EVENT_ID = '33333333-3333-4333-8333-333333333333';
const DOG_ID = '44444444-4444-4444-8444-444444444444';
const PLACE_ID = '55555555-5555-4555-8555-555555555555';
const DATE = '2026-12-06T10:00:00.000Z';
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
const otherUser = {
  ...user,
  id: OTHER_ID,
  email: 'elena.rusu@demo.dogapp',
  firstName: 'Elena',
  lastName: 'Rusu',
};
const breed: ApiModel<'Breed'> = {
  id: PLACE_ID,
  name: 'Beagle',
  size: 'MEDIUM',
  careTips: '',
  heatSensitive: false,
  breathingIssues: false,
  energyLevel: 4,
};
const dog: ApiModel<'Dog'> = {
  id: DOG_ID,
  ownerId: USER_ID,
  breedId: breed.id,
  name: 'Rex',
  birthDate: null,
  sex: 'MALE',
  size: 'MEDIUM',
  temperament: 'FRIENDLY',
  neutered: true,
  photoUrl: null,
  createdAt: DATE,
  updatedAt: DATE,
};
const profile: ApiModel<'PublicProfile'> = { ...user, dogs: [{ ...dog, breed }] };
const place: ApiModel<'Place'> = {
  id: PLACE_ID,
  name: 'Central Park',
  latitude: 46.77,
  longitude: 23.59,
  address: null,
  phone: null,
  website: null,
  openingHours: null,
  type: 'PARK',
  source: 'OSM',
  osmId: 'way/1',
  createdAt: DATE,
  updatedAt: DATE,
  reviewCount: 0,
  averageRating: null,
};
const rsvp = (status: ApiModel<'EventDogRsvp'>['status'] = 'GOING'): ApiModel<'EventDogRsvp'> => ({
  id: DOG_ID,
  eventId: EVENT_ID,
  userId: USER_ID,
  dogId: DOG_ID,
  status,
  createdAt: DATE,
  updatedAt: DATE,
});
const invitation = (status: 'PENDING' | 'ACCEPTED' = 'PENDING'): ApiModel<'EventInvitation'> => ({
  eventId: EVENT_ID,
  userId: USER_ID,
  invitedByUserId: OTHER_ID,
  status,
  dogIds: [],
  createdAt: DATE,
  updatedAt: DATE,
});
const event = (patch: Partial<ApiEvent> = {}): ApiEvent => ({
  id: EVENT_ID,
  title: 'Park walk',
  description: null,
  type: 'GROUP_WALK',
  visibility: 'PUBLIC',
  status: 'ACTIVE',
  organizerId: OTHER_ID,
  organizer: otherUser,
  placeId: PLACE_ID,
  place,
  locationText: null,
  startsAt: DATE,
  endsAt: '2026-12-06T12:00:00.000Z',
  maxParticipants: 4,
  createdAt: DATE,
  updatedAt: DATE,
  participants: [],
  invitations: [],
  goingDogsCount: 1,
  isFull: false,
  isOrganizer: false,
  currentUserInvitation: null,
  currentUserDogRsvps: [],
  ...patch,
});
const draft = {
  title: 'Real walk',
  type: 'GROUP_WALK' as const,
  visibility: 'PUBLIC' as const,
  startsAt: DATE,
  endsAt: '2026-12-06T12:00:00.000Z',
  placeId: PLACE_ID,
  organizerGoingDogIds: [DOG_ID],
  invitedUserIds: [OTHER_ID],
};

describe('Events and RSVP (API)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<unknown> | undefined;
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
  function badge(items: ApiEvent[] = []): void {
    http
      .match(
        (req) =>
          req.method === 'GET' &&
          req.url === '/api/events' &&
          req.params.get('tab') === 'INVITATIONS',
      )
      .forEach((req) => req.flush({ data: items }));
  }
  function contexts(): void {
    badge();
    http
      .match((req) => req.method === 'GET' && req.url.startsWith('/api/users/'))
      .forEach((req) =>
        req.flush({
          data: req.request.url.endsWith(USER_ID) ? profile : { ...otherUser, dogs: [] },
        }),
      );
    http.match('/api/places').forEach((req) => req.flush({ data: [place] }));
    http
      .match((req) => req.url === '/api/search/dogs')
      .forEach((req) =>
        req.flush({
          data: [
            {
              ...dog,
              id: OTHER_ID,
              ownerId: OTHER_ID,
              breed,
              owner: otherUser,
              ageGroup: 'ADULT',
              distanceKm: 2,
            },
          ],
          meta: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        }),
      );
  }
  async function finish(): Promise<void> {
    await render();
    contexts();
    await render();
    contexts();
    await fixture?.whenStable();
    fixture?.detectChanges();
  }
  async function openDetail(response = event()): Promise<EventDetailPageComponent> {
    await signIn();
    const view = TestBed.createComponent(EventDetailPageComponent);
    fixture = view;
    view.componentRef.setInput('id', EVENT_ID);
    TestBed.tick();
    contexts();
    http.expectOne('/api/events/' + EVENT_ID).flush({ data: response });
    await finish();
    return view.componentInstance;
  }
  async function openForm(
    inputs: Record<string, string> = {},
    response = event({ isOrganizer: true }),
  ): Promise<EventFormPageComponent> {
    await signIn();
    const view = TestBed.createComponent(EventFormPageComponent);
    fixture = view;
    for (const [key, value] of Object.entries(inputs)) view.componentRef.setInput(key, value);
    TestBed.tick();
    contexts();
    if (inputs['id']) http.expectOne('/api/events/' + EVENT_ID).flush({ data: response });
    await finish();
    return view.componentInstance;
  }
  function reject(
    url: string,
    status = 403,
    code = 'FORBIDDEN',
    message = 'Permission denied',
    details?: unknown,
  ): void {
    http
      .expectOne(url)
      .flush({ error: { code, message, details } }, { status, statusText: 'Error' });
  }

  describe('EventService and pending invitation badge', () => {
    it('sends authenticated tab queries and returns generated Event responses', async () => {
      await signIn();
      const service = TestBed.inject(EventService);
      TestBed.tick();
      badge();
      await render();
      for (const tab of ['PUBLIC', 'ORGANIZED', 'INVITATIONS', 'ALL'] as EventsTab[]) {
        const result = firstValueFrom(service.list(tab));
        const req = http.expectOne('/api/events?tab=' + tab);
        expect(req.request.headers.get('Authorization')).toBe('Bearer session-token');
        req.flush({ data: [event()] });
        expect(await result).toEqual([event()]);
      }
    });
    it('gets details and creates, patches, cancels and deletes through confirmed routes', async () => {
      const service = TestBed.inject(EventService);
      const get = firstValueFrom(service.getById(EVENT_ID));
      http.expectOne('/api/events/' + EVENT_ID).flush({ data: event() });
      expect(await get).toEqual(event());
      const create = firstValueFrom(service.createEvent(draft));
      const post = http.expectOne('/api/events');
      expect(post.request.method).toBe('POST');
      expect(post.request.body).toEqual(draft);
      post.flush({ data: event() });
      await create;
      const update = firstValueFrom(service.updateEvent(EVENT_ID, { title: 'Updated' }));
      const patch = http.expectOne('/api/events/' + EVENT_ID);
      expect(patch.request.method).toBe('PATCH');
      expect(patch.request.body).toEqual({ title: 'Updated' });
      patch.flush({ data: event({ title: 'Updated' }) });
      await update;
      const cancel = firstValueFrom(service.cancelEvent(EVENT_ID));
      const canceled = http.expectOne(`/api/events/${EVENT_ID}/cancel`);
      expect(canceled.request.method).toBe('POST');
      canceled.flush({ data: event({ status: 'CANCELLED' }) });
      expect((await cancel).status).toBe('CANCELLED');
      const remove = firstValueFrom(service.deleteEvent(EVENT_ID));
      const deletion = http.expectOne('/api/events/' + EVENT_ID);
      expect(deletion.request.method).toBe('DELETE');
      deletion.flush(null, { status: 204, statusText: 'No Content' });
      expect(await remove).toBeUndefined();
    });
    it('sends invitations, accepts with dog UUIDs and preserves the small declined response', async () => {
      const service = TestBed.inject(EventService);
      const invite = firstValueFrom(service.inviteUsers(EVENT_ID, [OTHER_ID]));
      const req = http.expectOne(`/api/events/${EVENT_ID}/invitations`);
      expect(req.request.body).toEqual({ userIds: [OTHER_ID] });
      req.flush({ data: event() });
      await invite;
      const accept = firstValueFrom(service.respondToInvitation(EVENT_ID, 'ACCEPTED', [DOG_ID]));
      const accepted = http.expectOne(`/api/events/${EVENT_ID}/invitations/respond`);
      expect(accepted.request.body).toEqual({ status: 'ACCEPTED', goingDogIds: [DOG_ID] });
      accepted.flush({ data: event({ currentUserInvitation: invitation('ACCEPTED') }) });
      expect((await accept).currentUserInvitation?.status).toBe('ACCEPTED');
      const decline = firstValueFrom(service.respondToInvitation(EVENT_ID, 'DECLINED'));
      const declined = http.expectOne(`/api/events/${EVENT_ID}/invitations/respond`);
      expect(declined.request.body).toEqual({ status: 'DECLINED', goingDogIds: [] });
      declined.flush({ data: { eventId: EVENT_ID, status: 'DECLINED' } });
      expect(await decline).toEqual({ eventId: EVENT_ID, status: 'DECLINED' });
    });
    it('PUTs each supported per-dog RSVP status and uses the returned counts', async () => {
      const service = TestBed.inject(EventService);
      for (const status of ['GOING', 'MAYBE', 'NOT_GOING'] as const) {
        const result = firstValueFrom(service.respondToEvent(EVENT_ID, DOG_ID, status));
        const req = http.expectOne(`/api/events/${EVENT_ID}/rsvp/${DOG_ID}`);
        expect(req.request.method).toBe('PUT');
        expect(req.request.body).toEqual({ status });
        req.flush({ data: event({ goingDogsCount: 12, currentUserDogRsvps: [rsvp(status)] }) });
        expect((await result).goingDogsCount).toBe(12);
      }
    });
    it('counts only PENDING invitations, polls and stops on logout', async () => {
      vi.useFakeTimers();
      await signIn();
      const service = TestBed.inject(EventService);
      TestBed.tick();
      badge([
        event({ currentUserInvitation: invitation() }),
        event({ id: PLACE_ID, currentUserInvitation: invitation('ACCEPTED') }),
        event(),
      ]);
      await render();
      expect(service.pendingInvitationsCount()).toBe(1);
      vi.advanceTimersByTime(INVITATIONS_POLL_MS);
      badge([]);
      await render();
      expect(service.pendingInvitationsCount()).toBe(0);
      TestBed.inject(AuthService).logout();
      TestBed.tick();
      await render();
      vi.advanceTimersByTime(INVITATIONS_POLL_MS * 2);
      http.expectNone('/api/events?tab=INVITATIONS');
      expect(service.pendingInvitationsCount()).toBe(0);
    });
    it('recovers invitation polling after a failed request', async () => {
      vi.useFakeTimers();
      await signIn();
      const service = TestBed.inject(EventService);
      TestBed.tick();
      reject('/api/events?tab=INVITATIONS', 500, 'INTERNAL_ERROR');
      await render();
      vi.advanceTimersByTime(INVITATIONS_POLL_MS);
      badge([event({ currentUserInvitation: invitation() })]);
      await render();
      expect(service.pendingInvitationsCount()).toBe(1);
    });
    it('returns ApiError with stable codes and validation fields', async () => {
      const request = firstValueFrom(TestBed.inject(EventService).createEvent(draft)).catch(
        (error) => error,
      );
      reject('/api/events', 400, 'VALIDATION_ERROR', 'Invalid fields', [
        { path: 'endsAt', message: 'End must be later' },
      ]);
      const error = await request;
      expect(error).toBeInstanceOf(ApiError);
      expect(error.fieldError('endsAt')).toBe('End must be later');
    });
  });

  describe('Events listing', () => {
    it('loads one selected tab at a time and shows server capacity/permission values', async () => {
      await signIn();
      const view = TestBed.createComponent(EventsPageComponent);
      fixture = view;
      TestBed.tick();
      badge();
      expect(view.nativeElement.textContent).toContain('Loading events');
      http
        .expectOne('/api/events?tab=PUBLIC')
        .flush({ data: [event({ goingDogsCount: 25, isFull: true })] });
      await finish();
      expect(view.nativeElement.textContent).toContain('25');
      expect(view.nativeElement.textContent).toContain('FULL');
      for (const tab of ['ORGANIZED', 'INVITATIONS', 'ALL'] as EventsTab[]) {
        view.componentInstance.setTab(tab);
        TestBed.tick();
        http.expectOne('/api/events?tab=' + tab).flush({ data: [] });
        await finish();
        expect(view.nativeElement.textContent).toContain('No events in this category yet');
      }
    });
    it('shows read errors with retry and honors the invitations query parameter', async () => {
      await signIn();
      const view = TestBed.createComponent(EventsPageComponent);
      fixture = view;
      view.componentRef.setInput('tab', 'INVITATIONS');
      view.componentRef.setInput('notice', 'invitation-declined');
      TestBed.tick();
      http
        .match('/api/events?tab=INVITATIONS')
        .forEach((req) =>
          req.flush(
            { error: { code: 'INTERNAL_ERROR', message: 'Failed' } },
            { status: 500, statusText: 'Error' },
          ),
        );
      await finish();
      expect(view.nativeElement.textContent).toContain('Retry events');
      expect(view.nativeElement.textContent).toContain('Invitation declined');
      view.componentInstance.eventsResource.reload();
      TestBed.tick();
      http.expectOne('/api/events?tab=INVITATIONS').flush({ data: [] });
      await finish();
      expect(view.componentInstance.activeTab()).toBe('INVITATIONS');
    });
  });

  describe('Event details, invitations and RSVP', () => {
    it('shows real organizer and dog links and preserves message organizer navigation', async () => {
      const page = await openDetail(
        event({ participants: [{ rsvp: rsvp(), dog, breed, owner: user }] }),
      );
      expect(fixture!.nativeElement.textContent).toContain('Rex');
      expect(
        (fixture!.nativeElement as HTMLElement).querySelector(`a[href="/dogs/${DOG_ID}"]`),
      ).not.toBeNull();
      page.onMessageOrganizer(OTHER_ID);
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/messages'], {
        queryParams: { with: OTHER_ID },
      });
    });
    it('accepts with owned dogs once and updates details and the invitation badge', async () => {
      const page = await openDetail(
        event({ visibility: 'PRIVATE', currentUserInvitation: invitation() }),
      );
      page.onAcceptInvitation(EVENT_ID);
      page.onAcceptInvitation(EVENT_ID);
      const req = http.expectOne(`/api/events/${EVENT_ID}/invitations/respond`);
      expect(req.request.body.goingDogIds).toEqual([DOG_ID]);
      req.flush({
        data: event({
          visibility: 'PRIVATE',
          currentUserInvitation: invitation('ACCEPTED'),
          currentUserDogRsvps: [rsvp()],
          goingDogsCount: 3,
        }),
      });
      await finish();
      expect(page.eventView()?.goingDogsCount).toBe(3);
      expect(page.getMyDogRsvpStatus(DOG_ID)).toBe('GOING');
      expect(page.pending()).toBe(false);
      expect(page.actionMessage()).toContain('accepted');
      expect(TestBed.inject(EventService).pendingInvitationsCount()).toBe(0);
    });
    it('declines safely without assuming an Event response and leaves private details', async () => {
      const page = await openDetail(
        event({ visibility: 'PRIVATE', currentUserInvitation: invitation() }),
      );
      page.onDeclineInvitation(EVENT_ID);
      http
        .expectOne(`/api/events/${EVENT_ID}/invitations/respond`)
        .flush({ data: { eventId: EVENT_ID, status: 'DECLINED' } });
      await finish();
      expect(page.eventView()).toBeNull();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/events'], {
        queryParams: { tab: 'INVITATIONS', notice: 'invitation-declined' },
      });
    });
    it('allows declining an invitation with no registered dogs', async () => {
      await signIn();
      const view = TestBed.createComponent(EventDetailPageComponent);
      fixture = view;
      view.componentRef.setInput('id', EVENT_ID);
      TestBed.tick();
      badge();
      http.expectOne('/api/users/' + USER_ID).flush({ data: { ...profile, dogs: [] } });
      http
        .expectOne('/api/events/' + EVENT_ID)
        .flush({ data: event({ visibility: 'PRIVATE', currentUserInvitation: invitation() }) });
      await finish();
      expect(view.nativeElement.textContent).toContain('Decline');
      view.componentInstance.onDeclineInvitation(EVENT_ID);
      http
        .expectOne(`/api/events/${EVENT_ID}/invitations/respond`)
        .flush({ data: { eventId: EVENT_ID, status: 'DECLINED' } });
      await finish();
    });
    it('requires an owned selected dog before acceptance', async () => {
      const page = await openDetail(event({ currentUserInvitation: invitation() }));
      page.inviteDogSelection.set([]);
      page.onAcceptInvitation(EVENT_ID);
      expect(page.actionError()).toContain('Select at least one');
      page.inviteDogSelection.set(['dog-rex']);
      page.onAcceptInvitation(EVENT_ID);
      http.expectNone((req) => req.method === 'POST');
    });
    it('uses the server RSVP response and displays capacity conflicts without inventing counts', async () => {
      const page = await openDetail();
      page.onDogRsvp(EVENT_ID, DOG_ID, 'GOING');
      http
        .expectOne(`/api/events/${EVENT_ID}/rsvp/${DOG_ID}`)
        .flush({ data: event({ currentUserDogRsvps: [rsvp()], goingDogsCount: 4, isFull: true }) });
      await finish();
      expect(page.eventView()?.isFull).toBe(true);
      expect(page.eventView()?.goingDogsCount).toBe(4);
      page.onDogRsvp(EVENT_ID, DOG_ID, 'MAYBE');
      reject(`/api/events/${EVENT_ID}/rsvp/${DOG_ID}`, 409, 'CONFLICT', 'Event is at capacity');
      await finish();
      expect(page.actionError()).toBe('Event is at capacity');
      expect(page.eventView()?.goingDogsCount).toBe(4);
    });
    it('keeps MAYBE/NOT_GOING usable at full capacity and blocks cancelled-event actions', async () => {
      const page = await openDetail(event({ isFull: true }));
      const going = [...(fixture!.nativeElement as HTMLElement).querySelectorAll('button')].find(
        (button) => button.textContent?.includes('✓ Going'),
      )!;
      expect(going.disabled).toBe(true);
      page.onDogRsvp(EVENT_ID, DOG_ID, 'NOT_GOING');
      http
        .expectOne(`/api/events/${EVENT_ID}/rsvp/${DOG_ID}`)
        .flush({ data: event({ status: 'CANCELLED' }) });
      await finish();
      page.onDogRsvp(EVENT_ID, DOG_ID, 'MAYBE');
      http.expectNone((req) => req.method === 'PUT');
    });
    it('uses server organizer permission rather than comparing organizerId locally', async () => {
      const page = await openDetail(event({ organizerId: USER_ID, isOrganizer: false }));
      page.confirmingCancel.set(true);
      page.confirmingDelete.set(true);
      page.extraInviteUserIds.set([OTHER_ID]);
      page.onConfirmCancelEvent(EVENT_ID);
      page.onConfirmDeleteEvent(EVENT_ID);
      page.onSendAdditionalInvites(EVENT_ID);
      http.expectNone((req) => ['POST', 'DELETE'].includes(req.method));
      expect(fixture!.nativeElement.textContent).not.toContain('Edit Event');
    });
    it('invites real owners and replaces details with the returned invitation list', async () => {
      const page = await openDetail(event({ isOrganizer: true }));
      page.extraInviteUserIds.set([OTHER_ID]);
      page.onSendAdditionalInvites(EVENT_ID);
      const req = http.expectOne(`/api/events/${EVENT_ID}/invitations`);
      expect(req.request.body).toEqual({ userIds: [OTHER_ID] });
      req.flush({
        data: event({
          isOrganizer: true,
          invitations: [
            { invitation: { ...invitation(), userId: OTHER_ID }, user: otherUser, invitedBy: user },
          ],
        }),
      });
      await finish();
      expect(page.extraInviteUserIds()).toEqual([]);
      expect(page.eventView()?.invitations.length).toBe(1);
    });
    it('confirms cancellation and deletion and preserves errors for denied mutations', async () => {
      const page = await openDetail(event({ isOrganizer: true }));
      page.onConfirmCancelEvent(EVENT_ID);
      http.expectNone((req) => req.method === 'POST');
      page.confirmingCancel.set(true);
      page.onConfirmCancelEvent(EVENT_ID);
      reject(`/api/events/${EVENT_ID}/cancel`);
      await finish();
      expect(page.actionError()).toContain('permission');
      page.onConfirmCancelEvent(EVENT_ID);
      http
        .expectOne(`/api/events/${EVENT_ID}/cancel`)
        .flush({ data: event({ isOrganizer: true, status: 'CANCELLED' }) });
      await finish();
      expect(page.eventView()?.status).toBe('CANCELLED');
      page.confirmingDelete.set(true);
      page.onConfirmDeleteEvent(EVENT_ID);
      http
        .expectOne('/api/events/' + EVENT_ID)
        .flush(null, { status: 204, statusText: 'No Content' });
      await finish();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/events'], {
        queryParams: { tab: 'ORGANIZED', notice: 'event-deleted' },
      });
    });
    it('handles inaccessible private details as unavailable and retries', async () => {
      await signIn();
      const view = TestBed.createComponent(EventDetailPageComponent);
      fixture = view;
      view.componentRef.setInput('id', EVENT_ID);
      TestBed.tick();
      contexts();
      reject('/api/events/' + EVENT_ID, 404, 'NOT_FOUND');
      await finish();
      expect(view.nativeElement.textContent).toContain('Event Not Found or Private');
      view.componentInstance.eventResource.reload();
      TestBed.tick();
      http.expectOne('/api/events/' + EVENT_ID).flush({ data: event() });
      await finish();
      expect(view.componentInstance.eventView()?.id).toBe(EVENT_ID);
    });
    it('cancels a pending mutation when leaving the detail page', async () => {
      const page = await openDetail();
      page.onDogRsvp(EVENT_ID, DOG_ID, 'MAYBE');
      const req = http.expectOne(`/api/events/${EVENT_ID}/rsvp/${DOG_ID}`);
      fixture!.destroy();
      fixture = undefined;
      expect(req.cancelled).toBe(true);
    });
    it('ignores a late response after an account switch and refreshes context', async () => {
      const page = await openDetail();
      page.onDogRsvp(EVENT_ID, DOG_ID, 'MAYBE');
      const stale = http.expectOne(`/api/events/${EVENT_ID}/rsvp/${DOG_ID}`);
      await signIn(otherUser);
      TestBed.tick();
      contexts();
      http.expectOne('/api/events/' + EVENT_ID).flush({ data: event({ goingDogsCount: 9 }) });
      stale.flush({ data: event({ goingDogsCount: 99 }) });
      await finish();
      expect(page.eventView()?.goingDogsCount).toBe(9);
      expect(page.actionMessage()).toBeNull();
    });
  });

  describe('Event form and owner selection', () => {
    it('handles numeric capacity from the actual input and a blank unlimited capacity', async () => {
      const page = await openForm({ visibility: 'PRIVATE' });
      page.eventForm.patchValue({ title: 'Numeric input test', locationText: 'Courtyard' });
      const input = (fixture!.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
        '#ev-capacity',
      )!;
      input.value = '2';
      input.dispatchEvent(new Event('input'));
      expect(page.eventForm.controls.maxParticipants.value).toBe(2);
      page.onSubmit();
      const req = http.expectOne('/api/events');
      expect(req.request.body.maxParticipants).toBe(2);
      req.flush({ data: event() });
      await finish();
      input.value = '';
      input.dispatchEvent(new Event('input'));
      page.onSubmit();
      const unlimited = http.expectOne('/api/events');
      expect(unlimited.request.body.maxParticipants).toBeNull();
      unlimited.flush({ data: event() });
      await finish();
    });
    it('preserves place/type/visibility/inviteUserId query context using real profile data', async () => {
      const page = await openForm({
        inviteUserId: OTHER_ID,
        placeId: PLACE_ID,
        type: 'BREED_MEETUP',
        visibility: 'PUBLIC',
      });
      expect(page.eventForm.controls.placeId.value).toBe(PLACE_ID);
      expect(page.eventForm.controls.type.value).toBe('BREED_MEETUP');
      expect(page.eventForm.controls.visibility.value).toBe('PUBLIC');
      expect(page.selectedInviteUserIds()).toEqual([OTHER_ID]);
      expect(page.myDogs()[0]?.id).toBe(DOG_ID);
    });
    it('validates required fields, private/public location, date ordering and capacity', async () => {
      const page = await openForm({ visibility: 'PRIVATE' });
      page.eventForm.patchValue({
        title: ' ',
        startsAt: '2026-12-06T16:00',
        endsAt: '2026-12-06T15:00',
        maxParticipants: 0,
      });
      page.onSubmit();
      expect(Object.keys(page.fieldErrors())).toEqual(
        expect.arrayContaining(['title', 'endsAt', 'locationText', 'maxParticipants']),
      );
      page.eventForm.controls.visibility.setValue('PUBLIC');
      page.onVisibilityChange();
      page.eventForm.patchValue({
        title: 'Walk',
        endsAt: '2026-12-06T17:00',
        maxParticipants: 501,
      });
      page.onSubmit();
      expect(page.fieldErrors()['placeId']).toContain('Choose a place');
      expect(page.fieldErrors()['maxParticipants']).toBeTruthy();
      http.expectNone((req) => req.method === 'POST');
    });
    it('creates a public event once with real UUIDs and navigates to the returned event', async () => {
      const page = await openForm({
        placeId: PLACE_ID,
        inviteUserId: OTHER_ID,
        visibility: 'PUBLIC',
      });
      page.eventForm.controls.title.setValue('  Real walk  ');
      page.onSubmit();
      page.onSubmit();
      const req = http.expectOne('/api/events');
      expect(req.request.body).toMatchObject({
        title: 'Real walk',
        placeId: PLACE_ID,
        invitedUserIds: [OTHER_ID],
        organizerGoingDogIds: [DOG_ID],
      });
      expect(req.request.body.startsAt).toMatch(/Z$/);
      expect(req.request.body.endsAt > req.request.body.startsAt).toBe(true);
      req.flush({ data: event() });
      await finish();
      expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/events', EVENT_ID]);
    });
    it('supports public custom locations and strips placeId from private requests', async () => {
      const page = await openForm();
      page.eventForm.patchValue({ title: 'Walk', locationText: '  Meeting area  ' });
      page.onSubmit();
      const req = http.expectOne('/api/events');
      expect(req.request.body.placeId).toBeNull();
      expect(req.request.body.locationText).toBe('Meeting area');
      req.flush({ data: event() });
      await finish();
      page.eventForm.controls.visibility.setValue('PRIVATE');
      page.onVisibilityChange();
      page.eventForm.controls.placeId.setValue(PLACE_ID);
      page.onSubmit();
      const privateReq = http.expectOne('/api/events');
      expect(privateReq.request.body.placeId).toBeNull();
      expect(privateReq.request.body.visibility).toBe('PRIVATE');
      privateReq.flush({ data: event({ visibility: 'PRIVATE' }) });
      await finish();
    });
    it('loads edit values and PATCHes without changing immutable visibility or invitation lists', async () => {
      const page = await openForm(
        { id: EVENT_ID },
        event({
          isOrganizer: true,
          visibility: 'PRIVATE',
          placeId: null,
          locationText: 'Courtyard',
        }),
      );
      expect(page.eventForm.controls.locationText.value).toBe('Courtyard');
      page.eventForm.controls.title.setValue('Edited');
      page.onSubmit();
      const req = http.expectOne('/api/events/' + EVENT_ID);
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body.title).toBe('Edited');
      expect(req.request.body.visibility).toBeUndefined();
      expect(req.request.body.invitedUserIds).toBeUndefined();
      req.flush({ data: event({ title: 'Edited' }) });
      await finish();
    });
    it('prevents editing for a non-organizer or a cancelled event', async () => {
      const page = await openForm(
        { id: EVENT_ID },
        event({ organizerId: USER_ID, isOrganizer: false }),
      );
      page.onSubmit();
      expect(fixture!.nativeElement.textContent).toContain('Cannot Edit Event');
      http.expectNone((req) => req.method === 'PATCH');
      page.editResource.set(event({ isOrganizer: true, status: 'CANCELLED' }));
      TestBed.tick();
      page.onSubmit();
      http.expectNone((req) => req.method === 'PATCH');
    });
    it('preserves drafts and displays field-specific API errors and capacity conflicts', async () => {
      const page = await openForm({ visibility: 'PRIVATE' });
      page.eventForm.patchValue({ title: 'Draft title', locationText: 'Courtyard' });
      page.onSubmit();
      reject('/api/events', 400, 'VALIDATION_ERROR', 'Invalid fields', [
        { path: 'endsAt', message: 'End must be later' },
      ]);
      await finish();
      expect(page.fieldErrors()['endsAt']).toBe('End must be later');
      expect(page.eventForm.controls.title.value).toBe('Draft title');
      expect(page.submitting()).toBe(false);
      page.onSubmit();
      reject('/api/events', 409, 'CONFLICT', 'Capacity is below the current participation');
      await finish();
      expect(page.formError()).toContain('Capacity is below');
    });
    it('deduplicates real owner search results and retains selected owners across result pages', async () => {
      await signIn();
      const view = TestBed.createComponent(EventOwnerPickerComponent);
      fixture = view;
      TestBed.tick();
      const req = http.expectOne((r) => r.url === '/api/search/dogs');
      const result = { ...dog, breed, owner: otherUser, ageGroup: 'ADULT', distanceKm: 2 };
      req.flush({
        data: [result, { ...result, id: OTHER_ID }],
        meta: { page: 1, pageSize: 20, total: 21, totalPages: 2 },
      });
      await finish();
      expect(view.componentInstance.owners().length).toBe(1);
      view.componentInstance.toggle(otherUser);
      view.componentInstance.page.set(2);
      TestBed.tick();
      http
        .expectOne((r) => r.url === '/api/search/dogs' && r.params.get('page') === '2')
        .flush({ data: [], meta: { page: 2, pageSize: 20, total: 21, totalPages: 2 } });
      await finish();
      expect(view.componentInstance.selectedIds()).toEqual([OTHER_ID]);
      expect(view.componentInstance.owners()[0]?.id).toBe(OTHER_ID);
    });
    it('allows creating without dogs when the profile returns an empty real dog list', async () => {
      const page = await openForm({ visibility: 'PRIVATE' });
      page.profileResource.set({ ...profile, dogs: [] });
      await finish();
      page.eventForm.patchValue({ title: 'Owner walk', locationText: 'Courtyard' });
      page.onSubmit();
      const req = http.expectOne('/api/events');
      expect(req.request.body.organizerGoingDogIds).toEqual([]);
      req.flush({ data: event() });
      await finish();
    });
    it('does not send reads or mutations for an anonymous session', () => {
      const view = TestBed.createComponent(EventFormPageComponent);
      fixture = view;
      TestBed.tick();
      view.componentInstance.onSubmit();
      http.expectNone(() => true);
    });
    it('cancels form submission on destruction', async () => {
      const page = await openForm({ visibility: 'PRIVATE' });
      page.eventForm.patchValue({ title: 'Walk', locationText: 'Courtyard' });
      page.onSubmit();
      const req = http.expectOne('/api/events');
      fixture!.destroy();
      fixture = undefined;
      expect(req.cancelled).toBe(true);
    });
  });
});

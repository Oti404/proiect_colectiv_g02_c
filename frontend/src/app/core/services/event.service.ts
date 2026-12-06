import { Injectable, effect, inject, signal } from '@angular/core';
import { Observable, catchError, interval, of, startWith, switchMap, tap } from 'rxjs';
import { ApiService } from '../api/api.service';
import { ApiModel } from '../api/api.types';
import type { paths } from '../api/schema';
import { AuthService } from '../auth/auth.service';

export type ApiEvent = ApiModel<'Event'>;
export type EventsTab = NonNullable<paths['/events']['get']['parameters']['query']>['tab'];
export type EventDraft = paths['/events']['post']['requestBody']['content']['application/json'];
export type EventPatch =
  paths['/events/{id}']['patch']['requestBody']['content']['application/json'];
type InvitationResponse =
  paths['/events/{id}/invitations/respond']['post']['responses'][200]['content']['application/json']['data'];
export type DeclinedInvitation = Exclude<InvitationResponse, ApiEvent>;
export type ActiveDogRsvp =
  paths['/events/{id}/rsvp/{dogId}']['put']['requestBody']['content']['application/json']['status'];
export const INVITATIONS_POLL_MS = 15_000;

@Injectable({ providedIn: 'root' })
export class EventService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  /** Existing header binding now reads real pending invitations; no header edits needed. */
  private readonly pendingCount = signal(0);
  private readonly invitationRefresh = signal(0);
  readonly pendingInvitationsCount = this.pendingCount.asReadonly();

  constructor() {
    effect((onCleanup) => {
      const userId = this.auth.user()?.id;
      this.invitationRefresh();
      if (!userId) {
        this.pendingCount.set(0);
        return;
      }
      const polling = interval(INVITATIONS_POLL_MS)
        .pipe(
          startWith(0),
          switchMap(() => this.list('INVITATIONS').pipe(catchError(() => of([])))),
        )
        .subscribe((events) => {
          if (this.auth.user()?.id === userId)
            this.pendingCount.set(
              events.filter((event) => event.currentUserInvitation?.status === 'PENDING').length,
            );
        });
      onCleanup(() => polling.unsubscribe());
    });
  }

  list(tab: EventsTab = 'PUBLIC'): Observable<ApiEvent[]> {
    return this.api.get<ApiEvent[]>('/events', { tab });
  }
  getById(eventId: string): Observable<ApiEvent> {
    return this.api.get<ApiEvent>(`/events/${eventId}`);
  }
  createEvent(draft: EventDraft): Observable<ApiEvent> {
    return this.api.post<ApiEvent>('/events', draft).pipe(tap(() => this.refreshInvitations()));
  }
  updateEvent(eventId: string, patch: EventPatch): Observable<ApiEvent> {
    return this.api
      .patch<ApiEvent>(`/events/${eventId}`, patch)
      .pipe(tap(() => this.refreshInvitations()));
  }
  deleteEvent(eventId: string): Observable<void> {
    return this.api.delete<void>(`/events/${eventId}`).pipe(tap(() => this.refreshInvitations()));
  }
  cancelEvent(eventId: string): Observable<ApiEvent> {
    return this.api
      .post<ApiEvent>(`/events/${eventId}/cancel`)
      .pipe(tap(() => this.refreshInvitations()));
  }
  inviteUsers(eventId: string, userIds: string[]): Observable<ApiEvent> {
    return this.api
      .post<ApiEvent>(`/events/${eventId}/invitations`, { userIds })
      .pipe(tap(() => this.refreshInvitations()));
  }
  respondToInvitation(
    eventId: string,
    status: 'ACCEPTED',
    goingDogIds: string[],
  ): Observable<ApiEvent>;
  respondToInvitation(eventId: string, status: 'DECLINED'): Observable<DeclinedInvitation>;
  respondToInvitation(
    eventId: string,
    status: 'ACCEPTED' | 'DECLINED',
    goingDogIds: string[] = [],
  ): Observable<InvitationResponse> {
    return this.api
      .post<InvitationResponse>(`/events/${eventId}/invitations/respond`, { status, goingDogIds })
      .pipe(tap(() => this.refreshInvitations()));
  }
  respondToEvent(eventId: string, dogId: string, status: ActiveDogRsvp): Observable<ApiEvent> {
    return this.api
      .put<ApiEvent>(`/events/${eventId}/rsvp/${dogId}`, { status })
      .pipe(tap(() => this.refreshInvitations()));
  }
  /** Narrow form prerequisite while the separate Places branch awaits integration. */
  listPlaces(): Observable<ApiModel<'Place'>[]> {
    return this.api.get<ApiModel<'Place'>[]>('/places');
  }
  refreshInvitations(): void {
    this.invitationRefresh.update((value) => value + 1);
  }
}

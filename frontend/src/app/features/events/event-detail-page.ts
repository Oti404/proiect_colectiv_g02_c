import { DatePipe } from '@angular/common';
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
import { Router, RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { nearestNeighborhood } from '../../core/auth/neighborhoods';
import { ApiEvent, ActiveDogRsvp, EventService } from '../../core/services/event.service';
import { UserService } from '../../core/services/user.service';
import { eventError } from './event-api-errors';
import { EventOwnerPickerComponent } from './event-owner-picker';

@Component({
  selector: 'app-event-detail-page',
  imports: [RouterLink, DatePipe, EventOwnerPickerComponent],
  templateUrl: './event-detail-page.html',
})
export class EventDetailPageComponent {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly events = inject(EventService);
  private readonly users = inject(UserService);
  private readonly destroyRef = inject(DestroyRef);
  private context = 0;
  readonly id = input<string>();
  readonly eventResource = rxResource({
    params: () =>
      this.auth.user() && this.id() ? { userId: this.auth.user()!.id, id: this.id()! } : undefined,
    stream: ({ params }) => this.events.getById(params.id),
  });
  readonly dogsResource = rxResource({
    params: () => this.auth.user()?.id,
    stream: ({ params }) => this.users.getPublicProfile(params),
  });
  readonly myDogs = computed(() =>
    this.dogsResource.hasValue() ? this.dogsResource.value().dogs : [],
  );
  readonly eventView = computed(() =>
    this.eventResource.hasValue() ? this.eventResource.value() : null,
  );
  readonly loadError = computed(() =>
    this.eventResource.error() ? eventError(this.eventResource.error()) : null,
  );
  readonly canUserRsvp = computed(() => {
    const event = this.eventView();
    return (
      !!event &&
      event.status === 'ACTIVE' &&
      (event.visibility === 'PUBLIC' ||
        event.isOrganizer ||
        event.currentUserInvitation?.status === 'ACCEPTED')
    );
  });
  readonly invitedIds = computed(
    () => this.eventView()?.invitations.map((invite) => invite.user.id) ?? [],
  );
  readonly inviteDogSelection = signal<string[]>([]);
  readonly extraInviteUserIds = signal<string[]>([]);
  readonly confirmingCancel = signal(false);
  readonly confirmingDelete = signal(false);
  readonly pending = signal(false);
  readonly actionMessage = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  constructor() {
    effect(() => {
      this.auth.user()?.id;
      this.id();
      untracked(() => {
        this.context++;
        this.pending.set(false);
        this.inviteDogSelection.set([]);
        this.extraInviteUserIds.set([]);
        this.confirmingCancel.set(false);
        this.confirmingDelete.set(false);
        this.actionMessage.set(null);
        this.actionError.set(null);
      });
    });
    effect(() => {
      const dogs = this.myDogs();
      untracked(() => this.inviteDogSelection.set(dogs[0] ? [dogs[0].id] : []));
    });
  }
  getMyDogRsvpStatus(dogId: string) {
    return (
      this.eventView()?.currentUserDogRsvps.find((rsvp) => rsvp.dogId === dogId)?.status ?? null
    );
  }
  isInviteDogSelected(dogId: string): boolean {
    return this.inviteDogSelection().includes(dogId);
  }
  toggleInviteDog(dogId: string): void {
    if (!this.pending())
      this.inviteDogSelection.update((ids) =>
        ids.includes(dogId) ? ids.filter((id) => id !== dogId) : [...ids, dogId],
      );
  }
  onAcceptInvitation(eventId: string): void {
    const event = this.actionEvent(eventId);
    if (!event || event.status !== 'ACTIVE' || event.currentUserInvitation?.status !== 'PENDING')
      return;
    const ids = this.inviteDogSelection();
    if (!ids.length || ids.some((id) => !this.myDogs().some((dog) => dog.id === id))) {
      this.actionError.set('Select at least one of your available dogs.');
      return;
    }
    this.run(this.events.respondToInvitation(eventId, 'ACCEPTED', ids), (result) =>
      this.acceptEvent(result, 'Invitation accepted and your selected dog(s) marked GOING.'),
    );
  }
  onDeclineInvitation(eventId: string): void {
    const event = this.actionEvent(eventId);
    if (!event || event.status !== 'ACTIVE' || !event.currentUserInvitation) return;
    this.run(this.events.respondToInvitation(eventId, 'DECLINED'), () => {
      // Decline returns only eventId/status; private-event access has been revoked.
      this.eventResource.set(undefined);
      void this.router.navigate(['/events'], {
        queryParams: { tab: 'INVITATIONS', notice: 'invitation-declined' },
      });
    });
  }
  onDogRsvp(eventId: string, dogId: string, status: ActiveDogRsvp): void {
    if (
      !this.actionEvent(eventId) ||
      !this.canUserRsvp() ||
      !this.myDogs().some((dog) => dog.id === dogId)
    )
      return;
    this.run(this.events.respondToEvent(eventId, dogId, status), (result) =>
      this.acceptEvent(result, `Updated RSVP to ${status}.`),
    );
  }
  onSendAdditionalInvites(eventId: string): void {
    const event = this.actionEvent(eventId);
    if (!event?.isOrganizer || event.status !== 'ACTIVE' || !this.extraInviteUserIds().length)
      return;
    this.run(this.events.inviteUsers(eventId, this.extraInviteUserIds()), (result) => {
      this.extraInviteUserIds.set([]);
      this.acceptEvent(result, 'Invitations sent.');
    });
  }
  onConfirmCancelEvent(eventId: string): void {
    const event = this.actionEvent(eventId);
    if (!event?.isOrganizer || event.status !== 'ACTIVE' || !this.confirmingCancel()) return;
    this.run(this.events.cancelEvent(eventId), (result) => {
      this.confirmingCancel.set(false);
      this.acceptEvent(result, 'Event cancelled.');
    });
  }
  onConfirmDeleteEvent(eventId: string): void {
    if (!this.actionEvent(eventId)?.isOrganizer || !this.confirmingDelete()) return;
    this.run(this.events.deleteEvent(eventId), () => {
      this.eventResource.set(undefined);
      void this.router.navigate(['/events'], {
        queryParams: { tab: 'ORGANIZED', notice: 'event-deleted' },
      });
    });
  }
  onMessageOrganizer(organizerId: string): void {
    void this.router.navigate(['/messages'], { queryParams: { with: organizerId } });
  }
  neighborhood(owner: { approxLatitude: number; approxLongitude: number }): string {
    return nearestNeighborhood(owner.approxLatitude, owner.approxLongitude);
  }
  private actionEvent(eventId: string): ApiEvent | null {
    const event = this.eventView();
    return !this.pending() && !this.eventResource.isLoading() && event?.id === eventId
      ? event
      : null;
  }
  private acceptEvent(event: ApiEvent, message: string): void {
    this.eventResource.set(event);
    this.actionMessage.set(message);
  }
  private run<T>(request: Observable<T>, next: (value: T) => void): void {
    const userId = this.auth.user()?.id;
    if (this.pending() || !userId) return;
    const context = this.context;
    const eventId = this.id();
    const isCurrent = () =>
      context === this.context && userId === this.auth.user()?.id && eventId === this.id();
    this.pending.set(true);
    this.actionMessage.set(null);
    this.actionError.set(null);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (isCurrent()) this.pending.set(false);
        }),
      )
      .subscribe({
        next: (value) => {
          if (isCurrent()) next(value);
        },
        error: (error: unknown) => {
          if (isCurrent()) this.actionError.set(eventError(error));
        },
      });
  }
}

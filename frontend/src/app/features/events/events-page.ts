import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, linkedSignal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { nearestNeighborhood } from '../../core/auth/neighborhoods';
import { ApiEvent, EventService, EventsTab } from '../../core/services/event.service';
import { eventError } from './event-api-errors';

@Component({
  selector: 'app-events-page',
  imports: [RouterLink, DatePipe],
  templateUrl: './events-page.html',
})
export class EventsPageComponent {
  private readonly events = inject(EventService);
  private readonly auth = inject(AuthService);
  readonly tab = input<string>();
  readonly notice = input<string>();
  readonly activeTab = linkedSignal<EventsTab>(() => {
    const tab = this.tab();
    return tab && ['PUBLIC', 'ORGANIZED', 'INVITATIONS', 'ALL'].includes(tab)
      ? (tab as EventsTab)
      : 'PUBLIC';
  });
  readonly pendingInvitationsCount = this.events.pendingInvitationsCount;
  readonly eventsResource = rxResource({
    params: () =>
      this.auth.user() ? { userId: this.auth.user()!.id, tab: this.activeTab() } : undefined,
    stream: ({ params }) => this.events.list(params.tab),
  });
  readonly displayedEvents = computed(() =>
    this.eventsResource.hasValue() ? this.eventsResource.value() : [],
  );
  readonly loadError = computed(() =>
    this.eventsResource.error() ? eventError(this.eventsResource.error()) : null,
  );
  setTab(tab: EventsTab): void {
    this.activeTab.set(tab);
  }
  getLocationLabel(event: ApiEvent): string {
    return event.place
      ? `${event.place.name} (${nearestNeighborhood(event.place.latitude, event.place.longitude)})`
      : (event.locationText ?? 'Location not specified');
  }
  neighborhood(owner: NonNullable<ApiEvent['organizer']>): string {
    return nearestNeighborhood(owner.approxLatitude, owner.approxLongitude);
  }
}

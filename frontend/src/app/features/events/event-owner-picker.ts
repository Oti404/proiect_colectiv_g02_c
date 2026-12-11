import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ApiModel } from '../../core/api/api.types';
import { AuthService } from '../../core/auth/auth.service';
import { nearestNeighborhood } from '../../core/auth/neighborhoods';
import { DEFAULT_SEARCH_FILTERS, SearchService } from '../../core/services/search.service';
import { UserService } from '../../core/services/user.service';

@Component({
  selector: 'app-event-owner-picker',
  template: `
    <div class="stack">
      <label
        >Find owners by owner, dog or breed name
        <input
          type="search"
          [value]="query()"
          (input)="onSearch($event)"
          maxlength="100"
          [disabled]="disabled()"
        />
      </label>
      @if (seedResource.isLoading()) {
        <p class="muted" role="status">Loading invited owner…</p>
      }
      @if (seedResource.error()) {
        <p class="error-text" role="alert">Could not load the invited owner's profile.</p>
        <button type="button" class="btn btn-subtle btn-sm" (click)="seedResource.reload()">
          Retry owner
        </button>
        <button type="button" class="btn btn-subtle btn-sm" (click)="skipSeed.set(true)">
          Continue without this owner
        </button>
      }
      @if (ownersResource.isLoading()) {
        <p class="muted" role="status">Searching owners…</p>
      }
      @if (ownersResource.error()) {
        <p class="error-text" role="alert">Could not find owners.</p>
        <button type="button" class="btn btn-subtle btn-sm" (click)="ownersResource.reload()">
          Retry owner search
        </button>
      }
      <div class="grid-2 checkboxes-grid">
        @for (owner of owners(); track owner.id) {
          <label class="row invite-checkbox-label">
            <input
              type="checkbox"
              [checked]="selectedIds().includes(owner.id)"
              [disabled]="disabled()"
              (change)="toggle(owner)"
            />
            <span>{{ owner.firstName }} {{ owner.lastName }} ({{ neighborhood(owner) }})</span>
          </label>
        }
      </div>
      @if (!ownersResource.isLoading() && owners().length === 0) {
        <p class="muted">No matching owners. Try another name.</p>
      }
      @if (ownersResource.hasValue() && ownersResource.value().meta.totalPages > 1) {
        <div class="row">
          <button
            type="button"
            class="btn btn-subtle btn-sm"
            [disabled]="disabled() || ownersResource.isLoading() || page() <= 1"
            (click)="page.set(page() - 1)"
          >
            Previous owners
          </button>
          <span>Page {{ page() }} of {{ ownersResource.value().meta.totalPages }}</span>
          <button
            type="button"
            class="btn btn-subtle btn-sm"
            [disabled]="
              disabled() ||
              ownersResource.isLoading() ||
              page() >= ownersResource.value().meta.totalPages
            "
            (click)="page.set(page() + 1)"
          >
            Next owners
          </button>
        </div>
      }
    </div>
  `,
})
export class EventOwnerPickerComponent {
  private readonly auth = inject(AuthService);
  private readonly search = inject(SearchService);
  private readonly users = inject(UserService);
  private readonly destroyRef = inject(DestroyRef);
  readonly initialUserId = input<string>();
  readonly excludedIds = input<string[]>([]);
  readonly disabled = input(false);
  readonly selectedIds = model<string[]>([]);
  readonly ready = model(true);
  readonly skipSeed = signal(false);
  readonly query = signal('');
  readonly searchQuery = signal('');
  readonly page = signal(1);
  private readonly chosen = signal<Record<string, ApiModel<'PublicUser'>>>({});
  private timer?: ReturnType<typeof setTimeout>;
  readonly seedResource = rxResource({
    params: () =>
      this.auth.user() && this.initialUserId() && !this.skipSeed()
        ? { userId: this.auth.user()!.id, id: this.initialUserId()! }
        : undefined,
    stream: ({ params }) => this.users.getPublicProfile(params.id),
  });
  readonly ownersResource = rxResource({
    params: () =>
      this.auth.user()
        ? { userId: this.auth.user()!.id, query: this.searchQuery(), page: this.page() }
        : undefined,
    stream: ({ params }) =>
      this.search.searchDogs({
        ...DEFAULT_SEARCH_FILTERS,
        query: params.query,
        page: params.page,
        pageSize: 20,
      }),
  });
  readonly owners = computed(() => {
    const candidates = new Map<string, ApiModel<'PublicUser'>>();
    for (const id of this.selectedIds()) {
      const owner = this.chosen()[id];
      if (owner) candidates.set(id, owner);
    }
    if (this.ownersResource.hasValue())
      for (const dog of this.ownersResource.value().items) candidates.set(dog.owner.id, dog.owner);
    return [...candidates.values()].filter(
      (owner) => owner.id !== this.auth.user()?.id && !this.excludedIds().includes(owner.id),
    );
  });
  constructor() {
    effect(() => {
      this.auth.user()?.id;
      untracked(() => {
        this.chosen.set({});
        this.selectedIds.set([]);
      });
    });
    effect(() => {
      const owner = this.seedResource.hasValue() ? this.seedResource.value() : null;
      this.ready.set(!this.initialUserId() || this.skipSeed() || !!owner);
      if (owner && owner.id !== this.auth.user()?.id)
        untracked(() => {
          this.chosen.update((chosen) => ({ ...chosen, [owner.id]: owner }));
          this.selectedIds.update((ids) => (ids.includes(owner.id) ? ids : [...ids, owner.id]));
        });
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.timer));
  }
  onSearch(event: Event): void {
    if (this.disabled()) return;
    const query = (event.target as HTMLInputElement).value;
    this.query.set(query);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.page.set(1);
      this.searchQuery.set(query);
    }, 300);
  }
  toggle(owner: ApiModel<'PublicUser'>): void {
    if (this.disabled()) return;
    this.chosen.update((chosen) => ({ ...chosen, [owner.id]: owner }));
    this.selectedIds.update((ids) =>
      ids.includes(owner.id) ? ids.filter((id) => id !== owner.id) : [...ids, owner.id],
    );
  }
  neighborhood(owner: ApiModel<'PublicUser'>): string {
    return nearestNeighborhood(owner.approxLatitude, owner.approxLongitude);
  }
}

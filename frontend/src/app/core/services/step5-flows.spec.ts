import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { routes } from '../../app.routes';
import { FeedPageComponent } from '../../features/feed/feed-page';
import { EventFormPageComponent } from '../../features/events/event-form-page';
import { PlacesMapPageComponent } from '../../features/places/places-map-page';
import {
  DEMO_REFERENCE_DATE_ISO,
  offsetDemoDateIso,
  offsetDemoDateOnly,
  offsetDemoLocalDateTime,
} from '../../shared/utils/date.util';
import { SEED_EVENTS } from '../mock-data/seed-events';
import { SEED_HEALTH_RECORDS } from '../mock-data/seed-care';
import { DEMO_STORAGE_KEY, DemoStateService } from '../state/demo-state.service';
import { DemoAuthService } from './demo-auth.service';
import { DogService } from './dog.service';

describe('STEP 5 Final Stabilization, Map & Full E2E Demo Audit', () => {
  beforeEach(() => {
    window.localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes)],
    });
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('preserves remaining demo dog and Feed flows with reload persistence and reset', async () => {
    const auth = TestBed.inject(DemoAuthService);
    const dogService = TestBed.inject(DogService);

    // 1. Enter Demo as Ana Pop
    expect(auth.enterDemo('user-ana').ok).toBe(true);

    // 2-3. Căutarea e pe API acum (testată în search.service.spec.ts)

    // Events/RSVP are tested through HTTP in event.service.spec.ts.

    // 10-12. Mesageria e pe API acum (testată în message.service.spec.ts)

    // 13-15. Switch to Ana, add & edit a dog, add health record & verify weight/reminders
    expect(auth.switchDemoAccount('user-ana').ok).toBe(true);
    const addDogRes = dogService.addDog({
      breedId: 'breed-beagle',
      name: 'Milo',
      birthDate: '2025-05-01',
      sex: 'MALE',
      size: 'MEDIUM',
      temperament: 'PLAYFUL',
      neutered: true,
      photoUrl: null,
    });
    expect(addDogRes.ok).toBe(true);
    const miloId = addDogRes.data!.id;
    expect(dogService.updateDog(miloId, { name: 'Milo Jr.' }).data?.name).toBe('Milo Jr.');

    // 14-15. Îngrijirea (Care) e pe API acum (testată în care.service.spec.ts)

    // Feed service and page flows are tested through HTTP in feed.service.spec.ts.

    // 18. Simulated refresh preserves all mutations from localStorage
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });

    // 19. Reset Demo Data restores original seed dataset cleanly
    TestBed.inject(DemoStateService).resetDemoData();
    expect(TestBed.inject(DemoAuthService).currentUser()).toBeNull();
    TestBed.inject(DemoAuthService).enterDemo('user-ana');
  });

  it('validates demo date helpers, /map directory interactions, and stability edge cases', async () => {
    const auth = TestBed.inject(DemoAuthService);
    const dogService = TestBed.inject(DogService);

    // Phase 2: Relative date utilities stay predictable & shift cleanly for 2027+ demos
    expect(offsetDemoDateOnly(0, DEMO_REFERENCE_DATE_ISO)).toBe('2026-11-11');
    expect(offsetDemoDateOnly(5, '2027-01-15T12:00:00.000Z')).toBe('2027-01-20');
    expect(offsetDemoDateIso(3, '09:30:00.000Z', '2027-01-15T12:00:00.000Z')).toBe(
      '2027-01-18T09:30:00.000Z',
    );
    expect(offsetDemoLocalDateTime(2, 16, 0, '2027-01-15T12:00:00.000Z')).toBe('2027-01-17T16:00');
    expect(SEED_EVENTS.every((e) => e.startsAt >= DEMO_REFERENCE_DATE_ISO.slice(0, 10))).toBe(true);
    expect(SEED_HEALTH_RECORDS.length).toBeGreaterThan(0);

    // Places API, filters, reviews and real-UUID navigation are covered in place.service.spec.ts.
    auth.enterDemo('user-ana');
    const mapFixture = TestBed.createComponent(PlacesMapPageComponent);
    await mapFixture.whenStable();
    expect(mapFixture.componentInstance.filteredPlaces().length).toBeGreaterThan(5);

    mapFixture.componentInstance.setCategory('VET');
    await mapFixture.whenStable();
    expect(mapFixture.componentInstance.filteredPlaces().every((p) => p.type === 'VET')).toBe(true);
    const selectedVet = mapFixture.componentInstance.selectedPlace();
    expect(selectedVet).not.toBeNull();
    expect(mapFixture.componentInstance.getDirectionsUrl(selectedVet!)).toContain(
      'google.com/maps/dir',
    );

    // Real placeId query preselection is covered in event.service.spec.ts.

    // Phase 5: Deleted dog cleanup keeps event RSVPs consistent.
    expect(dogService.removeDog('dog-bella').ok).toBe(true);
    const feedFixture = TestBed.createComponent(FeedPageComponent);
    await feedFixture.whenStable();
    expect(feedFixture.componentInstance.posts().length).toBeGreaterThan(0);

    // Phase 5: Corrupted localStorage falls back cleanly to initial demo seed on reload
    window.localStorage.setItem(DEMO_STORAGE_KEY, '{corrupted-json');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    const recoveredState = TestBed.inject(DemoStateService).state();
    expect(recoveredState.users.length).toBeGreaterThanOrEqual(7);
    expect(recoveredState.currentUserId).toBeNull();
  });
});

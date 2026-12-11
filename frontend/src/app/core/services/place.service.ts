import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../api/api.service';
import { ApiModel } from '../api/api.types';
import type { paths } from '../api/schema';

export type ApiPlace = ApiModel<'Place'>;
export type ApiPlaceDetail = ApiModel<'PlaceDetail'>;
export type ApiPlaceReview = ApiModel<'PlaceReview'>;
export type PlaceQuery = NonNullable<paths['/places']['get']['parameters']['query']>;
export type PlaceReviewDraft =
  paths['/places/{id}/reviews']['post']['requestBody']['content']['application/json'];

@Injectable({ providedIn: 'root' })
export class PlaceService {
  private readonly api = inject(ApiService);

  list(query: PlaceQuery = {}): Observable<ApiPlace[]> {
    return this.api.get<ApiPlace[]>('/places', query);
  }

  getById(placeId: string): Observable<ApiPlaceDetail> {
    return this.api.get<ApiPlaceDetail>(`/places/${placeId}`);
  }

  createReview(placeId: string, draft: PlaceReviewDraft): Observable<ApiPlaceReview> {
    return this.api.post<ApiPlaceReview>(`/places/${placeId}/reviews`, draft);
  }

  /** Real event context for the review selector; the Events screens are migrated separately. */
  listReviewEvents(): Observable<ApiModel<'Event'>[]> {
    return this.api.get<ApiModel<'Event'>[]>('/events', { tab: 'ALL' });
  }

  getExternalDirectionsUrl(place: Pick<ApiPlace, 'latitude' | 'longitude'>): string {
    return `https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`;
  }
}

import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../api/api.service';
import { ApiModel } from '../api/api.types';
import { DogSize, Sex, Temperament } from '../models';

export type ApiDogWithBreed = ApiModel<'DogWithBreed'>;
export type ApiDogDetail = ApiModel<'DogDetail'>;

export interface ApiDogDraft {
  breedId: string;
  name: string;
  birthDate?: string | null;
  sex: Sex;
  size: DogSize;
  temperament: Temperament;
  neutered?: boolean;
  photoUrl?: string | null;
}

export type ApiDogPatch = Partial<ApiDogDraft>;

@Injectable({ providedIn: 'root' })
export class DogService {
  private readonly api = inject(ApiService);

  getById(dogId: string): Observable<ApiDogDetail> {
    return this.api.get<ApiDogDetail>(`/dogs/${dogId}`);
  }

  create(draft: ApiDogDraft): Observable<ApiDogWithBreed> {
    return this.api.post<ApiDogWithBreed>('/dogs', draft);
  }

  update(dogId: string, patch: ApiDogPatch): Observable<ApiDogWithBreed> {
    return this.api.patch<ApiDogWithBreed>(`/dogs/${dogId}`, patch);
  }

  delete(dogId: string): Observable<void> {
    return this.api.delete<void>(`/dogs/${dogId}`);
  }
}

import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../api/api.service';
import { ApiModel } from '../api/api.types';

export type ApiSelfUser = ApiModel<'SelfUser'>;
export type ApiPublicProfile = ApiModel<'PublicProfile'>;
export type ApiBlockedUser = ApiModel<'BlockedUser'>;
export type ApiReport = ApiModel<'Report'>;

export interface UserMePatch {
  firstName?: string;
  lastName?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  latitude?: number;
  longitude?: number;
}

@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly api = inject(ApiService);

  getMe(): Observable<ApiSelfUser> {
    return this.api.get<ApiSelfUser>('/users/me');
  }

  updateMe(patch: UserMePatch): Observable<ApiSelfUser> {
    return this.api.patch<ApiSelfUser>('/users/me', patch);
  }

  deleteMe(password: string): Observable<void> {
    return this.api.delete<void>('/users/me', { password });
  }

  getPublicProfile(userId: string): Observable<ApiPublicProfile> {
    return this.api.get<ApiPublicProfile>(`/users/${userId}`);
  }

  listBlocks(): Observable<ApiBlockedUser[]> {
    return this.api.get<ApiBlockedUser[]>('/blocks');
  }

  block(userId: string): Observable<ApiBlockedUser> {
    return this.api.post<ApiBlockedUser>(`/blocks/${userId}`);
  }

  unblock(userId: string): Observable<void> {
    return this.api.delete<void>(`/blocks/${userId}`);
  }

  reportUser(reportedUserId: string, reason: string): Observable<ApiReport> {
    return this.api.post<ApiReport>('/reports', { reportedUserId, reason });
  }

  reportPost(postId: string, reason: string): Observable<ApiReport> {
    return this.api.post<ApiReport>('/reports', { postId, reason });
  }
}

import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../api/api.service';
import { ApiModel, Page } from '../api/api.types';
import type { paths } from '../api/schema';

export type ApiPost = ApiModel<'Post'>;
export type ApiComment = ApiModel<'Comment'>;
export type PostDraft = paths['/posts']['post']['requestBody']['content']['application/json'];
export type FeedQuery = NonNullable<paths['/posts']['get']['parameters']['query']>;

@Injectable({ providedIn: 'root' })
export class FeedService {
  private readonly api = inject(ApiService);

  list(query: FeedQuery = {}): Observable<Page<ApiPost>> {
    return this.api.getPage<ApiPost>('/posts', { page: 1, pageSize: 20, ...query });
  }

  createPost(draft: PostDraft): Observable<ApiPost> {
    return this.api.post<ApiPost>('/posts', draft);
  }

  deletePost(postId: string): Observable<void> {
    return this.api.delete<void>(`/posts/${postId}`);
  }

  likePost(postId: string): Observable<ApiModel<'LikeResult'>> {
    return this.api.post<ApiModel<'LikeResult'>>(`/posts/${postId}/like`);
  }

  unlikePost(postId: string): Observable<ApiModel<'LikeResult'>> {
    return this.api.delete<ApiModel<'LikeResult'>>(`/posts/${postId}/like`);
  }

  listComments(postId: string): Observable<ApiComment[]> {
    return this.api.get<ApiComment[]>(`/posts/${postId}/comments`);
  }

  addComment(postId: string, content: string): Observable<ApiComment> {
    return this.api.post<ApiComment>(`/posts/${postId}/comments`, { content });
  }
}

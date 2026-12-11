import { DatePipe } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';
import { ApiError, ApiModel } from '../../core/api/api.types';
import { AuthService } from '../../core/auth/auth.service';
import { nearestNeighborhood } from '../../core/auth/neighborhoods';
import { UserService } from '../../core/services/user.service';
import { ApiPost, FeedService } from '../../core/services/feed.service';
import { ImagePickerComponent } from '../../shared/components/image-picker';

function feedError(err: unknown): string {
  switch (ApiError.from(err).code) {
    case 'UNAUTHORIZED':
    case 'INVALID_TOKEN':
    case 'TOKEN_EXPIRED':
      return 'Your session has expired. Please sign in again.';
    case 'FORBIDDEN':
      return 'You do not have permission to perform this action.';
    case 'NOT_FOUND':
      return 'This post or tagged dog is no longer available.';
    case 'NETWORK_ERROR':
      return 'The server cannot be reached. Check your connection and try again.';
    case 'VALIDATION_ERROR':
      return 'Please check the highlighted fields.';
    default:
      return 'Could not complete this request. Please try again.';
  }
}

@Component({
  selector: 'app-feed-page',
  imports: [ReactiveFormsModule, RouterLink, DatePipe, ImagePickerComponent],
  templateUrl: './feed-page.html',
})
export class FeedPageComponent {
  private readonly fb = inject(FormBuilder);
  private readonly feedService = inject(FeedService);
  private readonly userService = inject(UserService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private session = 0;

  readonly currentUser = this.auth.user;
  /** Cât timp poza postării se încarcă, nu publicăm (am pierde poza). */
  readonly imageUploading = signal(false);
  readonly page = signal(1);
  readonly feedResource = rxResource({
    params: () =>
      this.currentUser() ? { userId: this.currentUser()!.id, page: this.page() } : undefined,
    stream: ({ params }) => this.feedService.list({ page: params.page, pageSize: 20 }),
  });
  readonly dogsResource = rxResource({
    params: () => this.currentUser()?.id,
    stream: ({ params }) => this.userService.getPublicProfile(params),
  });
  readonly myDogs = computed(() =>
    this.dogsResource.hasValue() ? this.dogsResource.value().dogs : [],
  );
  readonly posts = computed(() =>
    this.feedResource.hasValue() ? this.feedResource.value().items : [],
  );
  readonly meta = computed(() =>
    this.feedResource.hasValue() ? this.feedResource.value().meta : null,
  );
  readonly loadError = computed(() =>
    this.feedResource.error() ? feedError(this.feedResource.error()) : null,
  );

  readonly postError = signal<string | null>(null);
  readonly postSuccess = signal<string | null>(null);
  readonly postFieldErrors = signal<Record<string, string>>({});
  readonly confirmDeletePostId = signal<string | null>(null);
  readonly pending = signal<Record<string, boolean>>({});
  readonly busy = computed(() => Object.values(this.pending()).some(Boolean));
  readonly actionErrors = signal<Record<string, string>>({});
  readonly commentDrafts = signal<Record<string, string>>({});
  readonly commentErrors = signal<Record<string, string>>({});
  readonly reportPostId = signal<string | null>(null);
  readonly reportError = signal<string | null>(null);
  readonly reportForm = this.fb.nonNullable.group({
    reason: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(1000)]],
  });
  readonly postForm = this.fb.nonNullable.group({
    content: ['', [Validators.required, Validators.maxLength(2000)]],
    dogId: [''],
    imageUrl: [''],
  });

  constructor() {
    effect(() => {
      this.currentUser()?.id;
      untracked(() => {
        this.session++;
        this.page.set(1);
        this.postForm.reset();
        this.postError.set(null);
        this.postSuccess.set(null);
        this.postFieldErrors.set({});
        this.confirmDeletePostId.set(null);
        this.commentDrafts.set({});
        this.commentErrors.set({});
        this.actionErrors.set({});
        this.pending.set({});
        this.reportPostId.set(null);
        this.reportError.set(null);
      });
    });
  }

  isPending(key: string): boolean {
    return !!this.pending()[key];
  }

  retryFeed(): void {
    if (!this.busy()) this.feedResource.reload();
  }

  goToPage(page: number): void {
    if (
      this.busy() ||
      this.feedResource.isLoading() ||
      page < 1 ||
      page > (this.meta()?.totalPages ?? 1)
    )
      return;
    this.confirmDeletePostId.set(null);
    this.reportPostId.set(null);
    this.page.set(page);
  }

  onCreatePost(): void {
    if (this.busy() || this.feedResource.isLoading() || !this.currentUser()) return;
    if (this.imageUploading()) return;
    this.postError.set(null);
    this.postSuccess.set(null);
    this.postFieldErrors.set({});
    const raw = this.postForm.getRawValue();
    const content = raw.content.trim();
    const fields: Record<string, string> = {};
    if (!content) fields['content'] = 'Post content cannot be empty.';
    else if (content.length > 2000)
      fields['content'] = 'Post content must be at most 2000 characters.';
    if (raw.dogId && !this.myDogs().some((d) => d.id === raw.dogId))
      fields['dogId'] = 'Choose one of your available dogs.';
    if (Object.keys(fields).length) {
      this.postFieldErrors.set(fields);
      this.postForm.markAllAsTouched();
      return;
    }
    this.runRequest(
      'create',
      this.feedService.createPost({
        content,
        dogId: raw.dogId || null,
        imageUrl: raw.imageUrl || null,
      }),
      () => {
        this.postForm.reset();
        this.postSuccess.set('Post published to the community feed.');
        if (this.page() === 1) this.feedResource.reload();
        else this.page.set(1);
      },
      (error) => {
        this.postFieldErrors.set(
          Object.fromEntries(
            ['content', 'dogId', 'imageUrl'].flatMap((field) =>
              error.fieldError(field) ? [[field, error.fieldError(field)!]] : [],
            ),
          ),
        );
        this.postError.set(feedError(error));
      },
    );
  }

  onToggleLike(postId: string): void {
    const post = this.posts().find((p) => p.id === postId);
    if (!post || !this.currentUser() || this.feedResource.isLoading() || this.busy()) return;
    const previous = { likeCount: post.likeCount, isLikedByMe: post.isLikedByMe };
    this.actionErrors.update((state) => ({ ...state, [postId]: '' }));
    // Only the in-flight display is optimistic; the response supplies the final count and state.
    this.updatePost(postId, {
      isLikedByMe: !post.isLikedByMe,
      likeCount: post.likeCount + (post.isLikedByMe ? -1 : 1),
    });
    const request = post.isLikedByMe
      ? this.feedService.unlikePost(postId)
      : this.feedService.likePost(postId);
    this.runRequest(
      'like:' + postId,
      request,
      (result) =>
        this.updatePost(postId, { likeCount: result.likeCount, isLikedByMe: result.isLikedByMe }),
      (error) => {
        this.updatePost(postId, previous);
        this.actionErrors.update((state) => ({ ...state, [postId]: feedError(error) }));
      },
    );
  }

  requestDeletePost(postId: string): void {
    if (this.posts().find((p) => p.id === postId)?.canDelete) this.confirmDeletePostId.set(postId);
  }
  cancelDeletePost(): void {
    this.confirmDeletePostId.set(null);
  }

  confirmDeletePost(postId: string): void {
    if (
      this.busy() ||
      this.feedResource.isLoading() ||
      this.confirmDeletePostId() !== postId ||
      !this.posts().find((p) => p.id === postId)?.canDelete
    )
      return;
    this.actionErrors.update((state) => ({ ...state, [postId]: '' }));
    this.runRequest(
      'delete:' + postId,
      this.feedService.deletePost(postId),
      () => {
        this.confirmDeletePostId.set(null);
        this.postSuccess.set('Post deleted.');
        if (this.posts().length === 1 && this.page() > 1) this.page.update((page) => page - 1);
        else this.feedResource.reload();
      },
      (error) => this.actionErrors.update((state) => ({ ...state, [postId]: feedError(error) })),
    );
  }

  getCommentDraft(postId: string): string {
    return this.commentDrafts()[postId] ?? '';
  }
  getCommentError(postId: string): string | null {
    return this.commentErrors()[postId] || null;
  }
  onCommentInput(postId: string, event: Event): void {
    this.commentDrafts.update((state) => ({
      ...state,
      [postId]: (event.target as HTMLInputElement).value,
    }));
    this.commentErrors.update((state) => ({ ...state, [postId]: '' }));
  }

  loadComments(postId: string): void {
    if (this.busy() || this.feedResource.isLoading()) return;
    this.commentErrors.update((state) => ({ ...state, [postId]: '' }));
    this.runRequest(
      'comments:' + postId,
      this.feedService.listComments(postId),
      (comments) => this.updatePost(postId, { comments }),
      (error) => this.commentErrors.update((state) => ({ ...state, [postId]: feedError(error) })),
    );
  }

  onAddComment(postId: string, event: Event): void {
    event.preventDefault();
    if (this.busy() || this.feedResource.isLoading()) return;
    const content = this.getCommentDraft(postId).trim();
    if (!content || content.length > 1000) {
      this.commentErrors.update((state) => ({
        ...state,
        [postId]: !content
          ? 'Comment cannot be empty.'
          : 'Comments must be at most 1000 characters.',
      }));
      return;
    }
    this.commentErrors.update((state) => ({ ...state, [postId]: '' }));
    this.runRequest(
      'comment:' + postId,
      this.feedService.addComment(postId, content),
      (comment) => {
        const post = this.posts().find((p) => p.id === postId);
        if (post) this.updatePost(postId, { comments: [...post.comments, comment] });
        this.commentDrafts.update((state) => ({ ...state, [postId]: '' }));
      },
      (error) =>
        this.commentErrors.update((state) => ({
          ...state,
          [postId]: error.fieldError('content') ?? feedError(error),
        })),
    );
  }

  openReport(postId: string): void {
    if (this.isPending('report')) return;
    this.reportPostId.set(postId);
    this.reportForm.reset();
    this.reportError.set(null);
  }

  onReportPost(): void {
    const postId = this.reportPostId();
    const reason = this.reportForm.controls.reason.value.trim();
    if (!postId || this.busy() || this.feedResource.isLoading()) return;
    if (reason.length < 3 || reason.length > 1000) {
      this.reportError.set('Please describe the problem in 3–1000 characters.');
      return;
    }
    this.reportError.set(null);
    this.runRequest(
      'report',
      this.userService.reportPost(postId, reason),
      () => {
        this.reportPostId.set(null);
        this.postSuccess.set('Report submitted. Thank you.');
      },
      (error) =>
        this.reportError.set(
          error.code === 'ALREADY_REPORTED'
            ? 'You have already reported this post.'
            : (error.fieldError('reason') ?? feedError(error)),
        ),
    );
  }

  getFullName(user: ApiModel<'PublicUser'>): string {
    return `${user.firstName} ${user.lastName}`;
  }
  getInitials(user: ApiModel<'PublicUser'>): string {
    return (
      `${user.firstName.trim().charAt(0)}${user.lastName.trim().charAt(0)}`.toUpperCase() || '?'
    );
  }
  neighborhood(user: ApiModel<'PublicUser'>): string {
    return nearestNeighborhood(user.approxLatitude, user.approxLongitude);
  }

  private updatePost(postId: string, patch: Partial<ApiPost>): void {
    this.feedResource.update((page) =>
      page
        ? {
            ...page,
            items: page.items.map((post) => (post.id === postId ? { ...post, ...patch } : post)),
          }
        : page,
    );
  }

  /** Ignore late responses after an account switch, and cancel subscriptions when leaving Feed. */
  private runRequest<T>(
    key: string,
    request: Observable<T>,
    next: (value: T) => void,
    error: (err: ApiError) => void,
  ): void {
    const userId = this.currentUser()?.id;
    if (!userId || this.isPending(key)) return;
    const session = this.session;
    const isCurrent = () => this.session === session && this.currentUser()?.id === userId;
    this.pending.update((state) => ({ ...state, [key]: true }));
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (isCurrent()) this.pending.update((state) => ({ ...state, [key]: false }));
        }),
      )
      .subscribe({
        next: (value) => {
          if (isCurrent()) next(value);
        },
        error: (err: unknown) => {
          if (isCurrent()) error(ApiError.from(err));
        },
      });
  }
}

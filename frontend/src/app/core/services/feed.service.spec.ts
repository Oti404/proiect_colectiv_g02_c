import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { FeedPageComponent } from '../../features/feed/feed-page';
import { authInterceptor } from '../api/auth.interceptor';
import { ApiError, ApiModel } from '../api/api.types';
import { AuthService, AuthUser } from '../auth/auth.service';

const POST_IMAGE_URL =
  '/api/uploads/11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222.png';
import { ApiComment, ApiPost, FeedService } from './feed.service';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const POST_ID = '33333333-3333-4333-8333-333333333333';
const DOG_ID = '44444444-4444-4444-8444-444444444444';
const DATE = '2026-12-06T10:00:00.000Z';
const user: AuthUser = {
  id: USER_ID,
  email: 'ana.pop@demo.dogapp',
  emailVerified: true,
  firstName: 'Ana',
  lastName: 'Pop',
  avatarUrl: null,
  bio: null,
  approxLatitude: 46.77,
  approxLongitude: 23.59,
  consentAt: DATE,
  createdAt: DATE,
  updatedAt: DATE,
};
const dog: NonNullable<ApiPost['dog']> = {
  id: DOG_ID,
  ownerId: USER_ID,
  breedId: '55555555-5555-4555-8555-555555555555',
  name: 'Rex',
  birthDate: null,
  sex: 'MALE',
  size: 'MEDIUM',
  temperament: 'FRIENDLY',
  neutered: true,
  photoUrl: null,
  breed: { id: '55555555-5555-4555-8555-555555555555', name: 'Beagle', size: 'MEDIUM' },
};
const post = (patch: Partial<ApiPost> = {}): ApiPost => ({
  id: POST_ID,
  authorId: USER_ID,
  dogId: DOG_ID,
  content: 'A real park walk',
  imageUrl: null,
  createdAt: DATE,
  updatedAt: DATE,
  author: user,
  dog,
  comments: [],
  likedByUserIds: [],
  likeCount: 4,
  isLikedByMe: false,
  canDelete: true,
  ...patch,
});
const comment: ApiComment = {
  id: '66666666-6666-4666-8666-666666666666',
  postId: POST_ID,
  userId: OTHER_ID,
  content: 'See you there!',
  createdAt: DATE,
  updatedAt: DATE,
  author: { ...user, id: OTHER_ID, firstName: 'Elena', lastName: 'Rusu' },
};
const meta = (page = 1, total = 1, totalPages = 1) => ({ page, pageSize: 20, total, totalPages });

describe('Feed (API)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<FeedPageComponent> | undefined;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });
  afterEach(() => {
    fixture?.destroy();
    fixture = undefined;
    http.verify();
    localStorage.clear();
  });

  async function signIn(account = user): Promise<void> {
    const result = firstValueFrom(TestBed.inject(AuthService).login(account.email, 'pass1'));
    http
      .expectOne('/api/auth/login')
      .flush({ data: { token: 'real-session-token', user: account } });
    await result;
  }
  async function flushFeed(items = [post()], pagination = meta()): Promise<void> {
    http
      .expectOne((req) => req.url === '/api/posts' && req.method === 'GET')
      .flush({ data: items, meta: pagination });
    await fixture?.whenStable();
    fixture?.detectChanges();
  }
  async function openFeed(items = [post()], pagination = meta()): Promise<FeedPageComponent> {
    await signIn();
    fixture = TestBed.createComponent(FeedPageComponent);
    TestBed.tick();
    http
      .expectOne('/api/users/' + USER_ID)
      .flush({ data: { ...user, dogs: [dog] } satisfies ApiModel<'PublicProfile'> });
    await flushFeed(items, pagination);
    return fixture.componentInstance;
  }
  async function fail(
    url: string,
    status = 403,
    code = 'FORBIDDEN',
    details?: unknown,
  ): Promise<void> {
    http
      .expectOne(url)
      .flush(
        { error: { code, message: 'Backend error', details } },
        { status, statusText: 'Error' },
      );
    await fixture?.whenStable();
    fixture?.detectChanges();
  }

  describe('FeedService', () => {
    it('sends authenticated paginated filters and preserves backend metadata', async () => {
      await signIn();
      const result = firstValueFrom(
        TestBed.inject(FeedService).list({
          page: 2,
          pageSize: 10,
          authorId: USER_ID,
          dogId: DOG_ID,
        }),
      );
      const req = http.expectOne((r) => r.url === '/api/posts');
      expect(req.request.method).toBe('GET');
      expect(req.request.headers.get('Authorization')).toBe('Bearer real-session-token');
      expect(req.request.params.get('page')).toBe('2');
      expect(req.request.params.get('pageSize')).toBe('10');
      expect(req.request.params.get('authorId')).toBe(USER_ID);
      expect(req.request.params.get('dogId')).toBe(DOG_ID);
      req.flush({ data: [post()], meta: meta(2, 11, 2) });
      expect(await result).toEqual({ items: [post()], meta: meta(2, 11, 2) });
    });

    it('creates a typed post with an actual dog UUID and an uploaded image', async () => {
      const draft = { content: 'Park', dogId: DOG_ID, imageUrl: POST_IMAGE_URL };
      const result = firstValueFrom(TestBed.inject(FeedService).createPost(draft));
      const req = http.expectOne('/api/posts');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(draft);
      req.flush({ data: post(draft) });
      expect(await result).toEqual(post(draft));
    });

    it('deletes a post and accepts the 204 response', async () => {
      const result = firstValueFrom(TestBed.inject(FeedService).deletePost(POST_ID));
      const req = http.expectOne('/api/posts/' + POST_ID);
      expect(req.request.method).toBe('DELETE');
      req.flush(null, { status: 204, statusText: 'No Content' });
      expect(await result).toBeUndefined();
    });

    it('uses the server LikeResult for both like and unlike', async () => {
      const service = TestBed.inject(FeedService);
      for (const liked of [true, false]) {
        const result = firstValueFrom(
          liked ? service.likePost(POST_ID) : service.unlikePost(POST_ID),
        );
        const req = http.expectOne(`/api/posts/${POST_ID}/like`);
        expect(req.request.method).toBe(liked ? 'POST' : 'DELETE');
        const response = { postId: POST_ID, likeCount: liked ? 7 : 6, isLikedByMe: liked };
        req.flush({ data: response });
        expect(await result).toEqual(response);
      }
    });

    it('loads and creates comments with server authors and timestamps', async () => {
      const service = TestBed.inject(FeedService);
      const list = firstValueFrom(service.listComments(POST_ID));
      const get = http.expectOne(`/api/posts/${POST_ID}/comments`);
      expect(get.request.method).toBe('GET');
      get.flush({ data: [comment] });
      expect(await list).toEqual([comment]);
      const result = firstValueFrom(service.addComment(POST_ID, comment.content));
      const req = http.expectOne(`/api/posts/${POST_ID}/comments`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ content: comment.content });
      req.flush({ data: comment });
      expect(await result).toEqual(comment);
    });

    it('returns ApiError with field-specific validation details', async () => {
      const result = firstValueFrom(TestBed.inject(FeedService).createPost({ content: '' })).catch(
        (err) => err,
      );
      await fail('/api/posts', 400, 'VALIDATION_ERROR', [
        { path: 'content', message: 'Required', location: 'body' },
      ]);
      const error = await result;
      expect(error).toBeInstanceOf(ApiError);
      expect(error.fieldError('content')).toBe('Required');
    });
  });

  describe('FeedPageComponent', () => {
    it('shows loading, then server author, dog, timestamp, image and permission fields', async () => {
      await signIn();
      fixture = TestBed.createComponent(FeedPageComponent);
      TestBed.tick();
      expect(fixture.nativeElement.textContent).toContain('Loading community posts');
      expect(fixture.nativeElement.textContent).not.toContain('No Posts Visible');
      http.expectOne('/api/users/' + USER_ID).flush({ data: { ...user, dogs: [dog] } });
      await flushFeed([post({ canDelete: false, imageUrl: POST_IMAGE_URL })]);
      const html = fixture.nativeElement as HTMLElement;
      expect(html.textContent).toContain('Ana Pop');
      expect(html.textContent).toContain('Rex');
      expect(html.textContent).toContain('Like (4)');
      expect(html.textContent).not.toContain('Delete Post');
      expect(html.querySelector(`a[href="/dogs/${DOG_ID}"]`)).not.toBeNull();
      expect(html.querySelector(`a[href="/users/${USER_ID}"]`)).not.toBeNull();
      expect(html.querySelector('img.post-photo-img')?.getAttribute('src')).toBe(POST_IMAGE_URL);
    });

    it('shows an empty state for an empty backend page', async () => {
      await openFeed([], meta(1, 0, 0));
      expect(fixture!.nativeElement.textContent).toContain('No Posts Visible');
    });

    it('paginates using server metadata without fetching the full list', async () => {
      const page = await openFeed([post()], meta(1, 21, 2));
      page.goToPage(2);
      TestBed.tick();
      const req = http.expectOne('/api/posts?page=2&pageSize=20');
      req.flush({ data: [post({ id: OTHER_ID, content: 'Second page' })], meta: meta(2, 21, 2) });
      TestBed.tick();
      await fixture!.whenStable();
      fixture!.detectChanges();
      expect(page.posts().map((p) => p.content)).toEqual(['Second page']);
      expect(fixture!.nativeElement.textContent).toContain('Page 2 of 2');
      page.goToPage(3);
      TestBed.tick();
      http.expectNone((req) => req.url === '/api/posts');
    });

    it('shows API load errors with retry and keeps dog failures separate', async () => {
      await signIn();
      fixture = TestBed.createComponent(FeedPageComponent);
      TestBed.tick();
      await Promise.all([
        fail('/api/users/' + USER_ID, 500, 'INTERNAL_ERROR'),
        fail('/api/posts?page=1&pageSize=20', 500, 'INTERNAL_ERROR'),
      ]);
      expect(fixture.nativeElement.textContent).toContain('Could not complete this request');
      expect(fixture.nativeElement.textContent).toContain('Could not load your dogs');
      expect(fixture.nativeElement.textContent).not.toContain('No Posts Visible');
      fixture.componentInstance.retryFeed();
      TestBed.tick();
      await flushFeed();
      expect(fixture.componentInstance.posts()).toEqual([post()]);
    });

    it('validates whitespace, length and real dog selection before submission', async () => {
      const page = await openFeed();
      page.postForm.setValue({ content: '   ', dogId: '', imageUrl: '' });
      page.onCreatePost();
      expect(page.postFieldErrors()['content']).toBe('Post content cannot be empty.');
      page.postForm.setValue({
        content: 'x'.repeat(2001),
        dogId: 'dog-rex',
        imageUrl: '',
      });
      page.onCreatePost();
      expect(Object.keys(page.postFieldErrors()).sort()).toEqual(['content', 'dogId']);
      http.expectNone((req) => req.method === 'POST');
    });

    it('publishes a post once, with real dog and uploaded image, then reloads the first page', async () => {
      const page = await openFeed();
      page.postForm.setValue({
        content: '  A new walk  ',
        dogId: DOG_ID,
        imageUrl: POST_IMAGE_URL,
      });
      page.onCreatePost();
      page.onCreatePost();
      expect(page.isPending('create')).toBe(true);
      const req = http.expectOne('/api/posts');
      expect(req.request.body).toEqual({
        content: 'A new walk',
        dogId: DOG_ID,
        imageUrl: POST_IMAGE_URL,
      });
      req.flush({ data: post({ content: 'A new walk' }) });
      TestBed.tick();
      await flushFeed([post({ content: 'A new walk' })]);
      expect(page.postForm.controls.content.value).toBe('');
      expect(page.posts()[0]?.content).toBe('A new walk');
      expect(page.postSuccess()).toContain('published');
    });

    it('does not publish while the post image is still uploading', async () => {
      const page = await openFeed();
      page.postForm.controls.content.setValue('Wait for the photo');
      page.imageUploading.set(true);
      page.onCreatePost();
      http.expectNone((req) => req.url === '/api/posts' && req.method === 'POST');
      expect(page.isPending('create')).toBe(false);
    });

    it('preserves the post draft and displays API field errors when creation fails', async () => {
      const page = await openFeed();
      page.postForm.controls.content.setValue('Keep my draft');
      page.onCreatePost();
      await fail('/api/posts', 400, 'VALIDATION_ERROR', [
        { path: 'dogId', message: 'Dog unavailable' },
      ]);
      expect(page.postFieldErrors()['dogId']).toBe('Dog unavailable');
      expect(page.postForm.controls.content.value).toBe('Keep my draft');
      expect(page.isPending('create')).toBe(false);
    });

    it('optimistically likes once, disables pagination, and reconciles the server count', async () => {
      const page = await openFeed([post()], meta(1, 21, 2));
      page.onToggleLike(POST_ID);
      expect(page.posts()[0]?.isLikedByMe).toBe(true);
      expect(page.posts()[0]?.likeCount).toBe(5);
      page.onToggleLike(POST_ID);
      page.goToPage(2);
      TestBed.tick();
      http.expectNone('/api/posts?page=2&pageSize=20');
      http
        .expectOne(`/api/posts/${POST_ID}/like`)
        .flush({ data: { postId: POST_ID, likeCount: 9, isLikedByMe: true } });
      expect(page.posts()[0]?.likeCount).toBe(9);
      expect(page.isPending('like:' + POST_ID)).toBe(false);
      page.onToggleLike(POST_ID);
      expect(page.posts()[0]?.likeCount).toBe(8);
      const unlike = http.expectOne(`/api/posts/${POST_ID}/like`);
      expect(unlike.request.method).toBe('DELETE');
      unlike.flush({ data: { postId: POST_ID, likeCount: 7, isLikedByMe: false } });
      expect(page.posts()[0]?.likeCount).toBe(7);
    });

    it('rolls back a failed optimistic like without changing comments or permissions', async () => {
      const initial = post({ comments: [comment] });
      const page = await openFeed([initial]);
      page.onToggleLike(POST_ID);
      await fail(`/api/posts/${POST_ID}/like`, 500, 'INTERNAL_ERROR');
      expect(page.posts()[0]).toEqual(initial);
      expect(page.actionErrors()[POST_ID]).toContain('try again');
    });

    it('refreshes comments and adds a trimmed comment using the returned author', async () => {
      const page = await openFeed();
      page.loadComments(POST_ID);
      http.expectOne(`/api/posts/${POST_ID}/comments`).flush({ data: [comment] });
      expect(page.posts()[0]?.comments).toEqual([comment]);
      page.commentDrafts.set({ [POST_ID]: '  Hello  ' });
      page.onAddComment(POST_ID, new Event('submit'));
      page.onAddComment(POST_ID, new Event('submit'));
      const req = http.expectOne(`/api/posts/${POST_ID}/comments`);
      expect(req.request.body).toEqual({ content: 'Hello' });
      req.flush({ data: { ...comment, id: OTHER_ID, content: 'Hello' } });
      TestBed.tick();
      expect(page.posts()[0]?.comments.length).toBe(2);
      expect(page.getCommentDraft(POST_ID)).toBe('');
      expect(fixture!.nativeElement.textContent).toContain('Elena Rusu');
    });

    it('validates comments, preserves failed drafts, and allows retrying comment loads', async () => {
      const page = await openFeed();
      page.commentDrafts.set({ [POST_ID]: '   ' });
      page.onAddComment(POST_ID, new Event('submit'));
      expect(page.getCommentError(POST_ID)).toContain('empty');
      http.expectNone(`/api/posts/${POST_ID}/comments`);
      page.commentDrafts.set({ [POST_ID]: 'Keep this comment' });
      page.onAddComment(POST_ID, new Event('submit'));
      await fail(`/api/posts/${POST_ID}/comments`, 400, 'VALIDATION_ERROR', [
        { path: 'content', message: 'Invalid comment' },
      ]);
      expect(page.getCommentDraft(POST_ID)).toBe('Keep this comment');
      expect(page.getCommentError(POST_ID)).toBe('Invalid comment');
      page.loadComments(POST_ID);
      await fail(`/api/posts/${POST_ID}/comments`, 404, 'NOT_FOUND');
      expect(page.getCommentError(POST_ID)).toContain('no longer available');
      page.loadComments(POST_ID);
      http.expectOne(`/api/posts/${POST_ID}/comments`).flush({ data: [] });
      expect(page.getCommentError(POST_ID)).toBeNull();
    });

    it('requires server permission and inline confirmation before deleting', async () => {
      const page = await openFeed([post({ canDelete: false })]);
      page.requestDeletePost(POST_ID);
      page.confirmDeletePost(POST_ID);
      expect(page.confirmDeletePostId()).toBeNull();
      http.expectNone((req) => req.method === 'DELETE');
      page.retryFeed();
      TestBed.tick();
      await flushFeed();
      page.confirmDeletePost(POST_ID);
      http.expectNone((req) => req.method === 'DELETE');
      page.requestDeletePost(POST_ID);
      page.confirmDeletePost(POST_ID);
      page.confirmDeletePost(POST_ID);
      http
        .expectOne(`/api/posts/${POST_ID}`)
        .flush(null, { status: 204, statusText: 'No Content' });
      TestBed.tick();
      await flushFeed([], meta(1, 0, 0));
      expect(page.posts()).toEqual([]);
      expect(page.postSuccess()).toBe('Post deleted.');
    });

    it('preserves posts and reports permission errors on failed deletion', async () => {
      const page = await openFeed();
      page.requestDeletePost(POST_ID);
      page.confirmDeletePost(POST_ID);
      await fail(`/api/posts/${POST_ID}`);
      expect(page.posts()).toEqual([post()]);
      expect(page.actionErrors()[POST_ID]).toContain('permission');
    });

    it('returns to the previous page after deleting the last post on a later page', async () => {
      const page = await openFeed([post()], meta(1, 21, 2));
      page.goToPage(2);
      TestBed.tick();
      await flushFeed([post()], meta(2, 21, 2));
      page.requestDeletePost(POST_ID);
      page.confirmDeletePost(POST_ID);
      http
        .expectOne(`/api/posts/${POST_ID}`)
        .flush(null, { status: 204, statusText: 'No Content' });
      TestBed.tick();
      http
        .expectOne('/api/posts?page=1&pageSize=20')
        .flush({ data: [post({ id: OTHER_ID })], meta: meta(1, 20, 1) });
      TestBed.tick();
      await fixture!.whenStable();
      expect(page.page()).toBe(1);
    });

    it('reuses user reporting and handles ALREADY_REPORTED gracefully', async () => {
      const page = await openFeed([post({ canDelete: false })]);
      page.openReport(POST_ID);
      page.reportForm.controls.reason.setValue('   ');
      page.onReportPost();
      http.expectNone('/api/reports');
      page.reportForm.controls.reason.setValue('  Spam content  ');
      page.onReportPost();
      page.onReportPost();
      const req = http.expectOne('/api/reports');
      expect(req.request.body).toEqual({ postId: POST_ID, reason: 'Spam content' });
      req.flush(
        { error: { code: 'ALREADY_REPORTED', message: 'Duplicate' } },
        { status: 409, statusText: 'Conflict' },
      );
      expect(page.reportError()).toBe('You have already reported this post.');
      expect(page.isPending('report')).toBe(false);
    });

    it('reloads backend posts on a new page instance instead of reading demo persistence', async () => {
      await openFeed();
      fixture!.destroy();
      fixture = TestBed.createComponent(FeedPageComponent);
      TestBed.tick();
      http.expectOne('/api/users/' + USER_ID).flush({ data: { ...user, dogs: [] } });
      await flushFeed([
        post({ content: 'Persisted by backend', isLikedByMe: true, likeCount: 12 }),
      ]);
      expect(fixture.componentInstance.posts()[0]?.content).toBe('Persisted by backend');
      expect(fixture.componentInstance.posts()[0]?.likeCount).toBe(12);
    });

    it('does not request data or allow mutations without a real session', () => {
      fixture = TestBed.createComponent(FeedPageComponent);
      TestBed.tick();
      fixture.componentInstance.onCreatePost();
      fixture.componentInstance.onToggleLike(POST_ID);
      http.expectNone(() => true);
      expect(fixture.nativeElement.textContent).toContain('Please sign in');
    });

    it('reloads data on account switch and ignores a late mutation response', async () => {
      const page = await openFeed();
      page.onToggleLike(POST_ID);
      const like = http.expectOne(`/api/posts/${POST_ID}/like`);
      await signIn({ ...user, id: OTHER_ID, email: 'elena.rusu@demo.dogapp', firstName: 'Elena' });
      TestBed.tick();
      http.expectOne('/api/users/' + OTHER_ID).flush({ data: { ...user, id: OTHER_ID, dogs: [] } });
      const loaded = flushFeed([post({ isLikedByMe: false, likeCount: 2, canDelete: false })]);
      like.flush({ data: { postId: POST_ID, isLikedByMe: true, likeCount: 99 } });
      await loaded;
      expect(page.posts()[0]?.likeCount).toBe(2);
      expect(page.posts()[0]?.isLikedByMe).toBe(false);
      expect(page.busy()).toBe(false);
    });

    it('lets the shared interceptor end an expired session', async () => {
      const page = await openFeed();
      page.onToggleLike(POST_ID);
      await fail(`/api/posts/${POST_ID}/like`, 401, 'TOKEN_EXPIRED');
      expect(TestBed.inject(AuthService).user()).toBeNull();
      expect(page.posts()).toEqual([]);
      http.expectNone((req) => req.url === '/api/posts');
    });

    it('cancels pending mutations when the page is destroyed', async () => {
      const page = await openFeed();
      page.onToggleLike(POST_ID);
      const req = http.expectOne(`/api/posts/${POST_ID}/like`);
      fixture!.destroy();
      fixture = undefined;
      expect(req.cancelled).toBe(true);
    });
  });
});

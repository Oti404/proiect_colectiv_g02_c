import { DestroyRef, Injectable, effect, inject, signal } from '@angular/core';
import { Observable, Subscription, interval, map, startWith, switchMap, tap } from 'rxjs';
import { ApiService } from '../api/api.service';
import { ApiModel } from '../api/api.types';
import { AuthService } from '../auth/auth.service';

export type ApiConversation = ApiModel<'Conversation'>;
export type ApiMessage = ApiModel<'Message'>;
export type ApiChatCandidate = ApiModel<'PublicUser'> & { distanceKm: number };

export interface MessagesPage {
  messages: ApiMessage[];
  hasMore: boolean;
}

/** Cât de des verificăm mesajele noi (decis: polling, fără WebSocket). */
export const CHAT_POLL_MS = 4_000;
export const INBOX_POLL_MS = 15_000;
export const MESSAGES_PAGE_SIZE = 50;
/** Câți câini citim din căutare ca să construim lista „Start new chat” (maximul API-ului). */
export const CHAT_CANDIDATES_LIMIT = 100;

/**
 * Mesageria, prin `/api/conversations` și `/api/messages`.
 *
 * Ține lista de conversații și numărul de mesaje necitite (badge-ul din meniu), reîmprospătate
 * prin polling cât timp utilizatorul e logat. Mesajele conversației deschise le încarcă pagina.
 *
 * Alte pagini deschid un chat navigând la `/messages?with=<userId>`.
 */
@Injectable({ providedIn: 'root' })
export class MessageService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  private readonly conversationList = signal<ApiConversation[]>([]);
  private readonly unread = signal(0);

  readonly conversations = this.conversationList.asReadonly();
  readonly totalUnreadCount = this.unread.asReadonly();

  private inboxPolling?: Subscription;

  constructor() {
    // Badge-ul de necitite: polling doar cât timp există o sesiune.
    effect(() => {
      this.inboxPolling?.unsubscribe();
      this.inboxPolling = undefined;
      if (!this.auth.isAuthenticated()) {
        this.conversationList.set([]);
        this.unread.set(0);
        return;
      }
      this.inboxPolling = interval(INBOX_POLL_MS)
        .pipe(
          startWith(0),
          switchMap(() => this.api.get<{ count: number }>('/messages/unread-count')),
        )
        .subscribe({ next: (res) => this.unread.set(res.count), error: () => undefined });
    });
    inject(DestroyRef).onDestroy(() => this.inboxPolling?.unsubscribe());
  }

  /** Reîncarcă lista de conversații (cele cu activitate recentă primele). */
  loadConversations(): Observable<ApiConversation[]> {
    return this.api.get<ApiConversation[]>('/conversations').pipe(
      tap((list) => {
        this.conversationList.set(list);
        this.unread.set(list.reduce((sum, c) => sum + c.unreadCount, 0));
      }),
    );
  }

  getConversation(conversationId: string): Observable<ApiConversation> {
    return this.api.get<ApiConversation>(`/conversations/${conversationId}`);
  }

  /** Deschide conversația cu un utilizator sau o întoarce pe cea existentă. */
  startConversation(userId: string): Observable<ApiConversation> {
    return this.api.post<ApiConversation>('/conversations', { userId });
  }

  /** Ultimele mesaje, sau cele dinainte de `before` (scroll în sus), sau cele după `after` (polling). */
  listMessages(
    conversationId: string,
    cursor: { before?: string; after?: string } = {},
  ): Observable<MessagesPage> {
    return this.api
      .getPage<ApiMessage, { hasMore: boolean; limit: number }>(
        `/conversations/${conversationId}/messages`,
        { ...cursor, limit: MESSAGES_PAGE_SIZE },
      )
      .pipe(map((page) => ({ messages: page.items, hasMore: page.meta.hasMore })));
  }

  sendMessage(conversationId: string, content: string): Observable<ApiMessage> {
    return this.api.post<ApiMessage>(`/conversations/${conversationId}/messages`, { content });
  }

  markAsRead(conversationId: string): Observable<void> {
    return this.api.post<void>(`/conversations/${conversationId}/read`).pipe(
      tap(() => {
        const list = this.conversationList();
        const target = list.find((c) => c.id === conversationId);
        if (!target || target.unreadCount === 0) return;
        this.unread.update((n) => Math.max(0, n - target.unreadCount));
        this.conversationList.set(
          list.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)),
        );
      }),
    );
  }

  /**
   * Oameni cu care poți începe un chat („Start new chat”). API-ul nu are o listă de utilizatori,
   * așa că îi luăm pe stăpânii câinilor din căutare: fără filtru de distanță, cei blocați sunt deja
   * excluși de backend. Fiecare stăpân apare o dată, cei mai apropiați primii.
   */
  listChatCandidates(): Observable<ApiChatCandidate[]> {
    return this.api
      .getPage<ApiModel<'DogSearchResult'>>('/search/dogs', { pageSize: CHAT_CANDIDATES_LIMIT })
      .pipe(
        map((page) => {
          const myId = this.auth.user()?.id;
          const byId = new Map<string, ApiChatCandidate>();
          for (const dog of page.items) {
            if (dog.owner.id === myId || byId.has(dog.owner.id)) continue;
            byId.set(dog.owner.id, { ...dog.owner, distanceKm: dog.distanceKm });
          }
          return [...byId.values()].sort((a, b) => a.distanceKm - b.distanceKm);
        }),
      );
  }
}

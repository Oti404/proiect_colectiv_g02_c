import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth/auth.service';
import { EventService, MessageService } from './core/services';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  private readonly auth = inject(AuthService);
  private readonly eventService = inject(EventService);
  private readonly messageService = inject(MessageService);
  private readonly router = inject(Router);

  readonly currentUser = this.auth.user;
  readonly isAuthenticated = this.auth.isAuthenticated;
  readonly unreadMessagesCount = this.messageService.totalUnreadCount;
  readonly pendingInvitationsCount = this.eventService.pendingInvitationsCount;

  onLogout(): void {
    this.auth.logout();
    void this.router.navigate(['/login']);
  }
}

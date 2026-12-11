import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { TokenStorageService } from './core/api/token-storage.service';
import { AuthService } from './core/auth/auth.service';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  afterEach(() => TestBed.inject(TokenStorageService).clear());

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the DogApp header', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand')?.textContent).toContain('DogApp');
    expect(compiled.textContent).not.toContain('Reset Data');
  });

  it('shows the signed-in user linking to the profile, without an account switcher', async () => {
    TestBed.inject(TokenStorageService).set('tok');
    TestBed.inject(AuthService).syncUser({
      id: 'u1',
      email: 'ana.pop@demo.dogapp',
      firstName: 'Ana',
      lastName: 'Pop',
    } as Parameters<AuthService['syncUser']>[0]);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    const chip = compiled.querySelector('a.user-chip');
    expect(chip?.textContent).toContain('Ana');
    expect(chip?.getAttribute('href')).toBe('/profile');
    expect(compiled.querySelector('select')).toBeNull();
  });
});

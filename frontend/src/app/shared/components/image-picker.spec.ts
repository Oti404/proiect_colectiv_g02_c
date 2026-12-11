import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { authInterceptor } from '../../core/api/auth.interceptor';
import { TokenStorageService } from '../../core/api/token-storage.service';
import { UploadService, validateImageFile } from '../../core/services/upload.service';
import { ImagePickerComponent } from './image-picker';

const UPLOADED =
  '/api/uploads/11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222.png';

@Component({
  imports: [ReactiveFormsModule, ImagePickerComponent],
  template: `<app-image-picker
    inputId="photo"
    [formControl]="control"
    (uploadingChange)="uploading = $event"
  />`,
})
class HostComponent {
  readonly control = new FormControl('', { nonNullable: true });
  uploading = false;
}

function pngFile(size = 16): File {
  return new File([new Uint8Array(size)], 'rex.png', { type: 'image/png' });
}

describe('Image upload', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.inject(TokenStorageService).clear();
  });

  it('UploadService posts the raw file with its own content type and the token', async () => {
    TestBed.inject(TokenStorageService).set('tok');
    const file = pngFile();
    const result = firstValueFrom(TestBed.inject(UploadService).uploadImage(file));
    const req = http.expectOne('/api/uploads/images');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBe(file);
    expect(req.request.detectContentTypeHeader()).toBe('image/png');
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok');
    req.flush({ data: { url: UPLOADED } }, { status: 201, statusText: 'Created' });
    expect(await result).toEqual({ url: UPLOADED });
  });

  it('validates the type and size in the browser', () => {
    expect(validateImageFile(pngFile())).toBeNull();
    expect(validateImageFile(new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' }))).toContain(
      'JPEG, PNG, GIF or WebP',
    );
    expect(validateImageFile(pngFile(5 * 1024 * 1024 + 1))).toContain('5 MB');
  });

  function pick(fixture: ReturnType<typeof TestBed.createComponent<HostComponent>>, file: File) {
    const input = fixture.nativeElement.querySelector('input[type=file]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  it('uploads the chosen file and sets the control to the returned URL', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    pick(fixture, pngFile());

    expect(fixture.componentInstance.uploading).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Uploading…');
    http.expectOne('/api/uploads/images').flush({ data: { url: UPLOADED } });
    fixture.detectChanges();

    expect(fixture.componentInstance.control.value).toBe(UPLOADED);
    expect(fixture.componentInstance.uploading).toBe(false);
    expect(fixture.nativeElement.querySelector('img')?.getAttribute('src')).toBe(UPLOADED);

    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.control.value).toBe('');
    expect(fixture.nativeElement.querySelector('img')).toBeNull();
  });

  it('shows the existing value and rejects invalid files without calling the API', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.control.setValue('https://images.example/rex.jpg');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('img')?.getAttribute('src')).toBe(
      'https://images.example/rex.jpg',
    );

    pick(fixture, new File(['text'], 'notes.txt', { type: 'text/plain' }));
    http.expectNone('/api/uploads/images');
    expect(fixture.nativeElement.querySelector('[role=alert]')?.textContent).toContain(
      'JPEG, PNG, GIF or WebP',
    );
    expect(fixture.componentInstance.control.value).toBe('https://images.example/rex.jpg');
  });

  it('keeps the previous value and explains a rejected upload', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    pick(fixture, pngFile());
    http
      .expectOne('/api/uploads/images')
      .flush(
        { error: { code: 'UNSUPPORTED_IMAGE', message: 'nope' } },
        { status: 415, statusText: 'Unsupported Media Type' },
      );
    fixture.detectChanges();

    expect(fixture.componentInstance.control.value).toBe('');
    expect(fixture.componentInstance.uploading).toBe(false);
    expect(fixture.nativeElement.querySelector('[role=alert]')?.textContent).toContain(
      'not a JPEG, PNG, GIF or WebP',
    );
  });
});

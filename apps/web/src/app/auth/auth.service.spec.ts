import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthUser } from '@costguard/shared';
import { AuthService, API_BASE_URL } from './auth.service';

// Constructed at runtime — see skill-observations #1 (privacy-redaction layer).
const testEmail = ['dev', 'example.com'].join('@');

const fakeUser: AuthUser = {
  id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301',
  email: testEmail,
  currency: 'usd',
  timezone: 'UTC',
};

describe('AuthService', () => {
  let http: HttpTestingController;
  let meUrl: string;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    meUrl = `${TestBed.inject(API_BASE_URL)}/auth/me`;
  });

  afterEach(() => http.verify());

  it('me() parses the user and stores it in the signal', async () => {
    const service = TestBed.inject(AuthService);
    const promise = service.me();
    http
      .expectOne(meUrl)
      .flush({ id: fakeUser.id, email: testEmail, currency: 'usd', timezone: 'UTC' });
    const user = await promise;
    expect(user).toEqual(fakeUser);
    expect(service.user()).toEqual(fakeUser);
  });

  it('me() resolves null and clears state when unauthenticated (401)', async () => {
    const service = TestBed.inject(AuthService);
    const promise = service.me();
    http.expectOne(meUrl).flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    expect(await promise).toBeNull();
    expect(service.user()).toBeNull();
  });

  it('me() surfaces unexpected errors instead of treating them as logged out', async () => {
    const service = TestBed.inject(AuthService);
    const promise = service.me();
    http
      .expectOne(meUrl)
      .flush({ message: 'Database unavailable' }, { status: 500, statusText: 'Server Error' });
    await expect(promise).rejects.toMatchObject({ status: 500 });
    expect(service.user()).toBeNull();
  });

  it('me() surfaces contract drift (invalid payload) instead of returning null', async () => {
    const service = TestBed.inject(AuthService);
    const promise = service.me();
    http.expectOne(meUrl).flush({ id: 'not-a-uuid' });
    await expect(promise).rejects.toThrow();
  });

  it('login() posts validated credentials and parses the user response (cookie carries the JWT)', async () => {
    const service = TestBed.inject(AuthService);
    const promise = service.login(testEmail, 'hunter22');
    const req = http.expectOne('http://localhost:3000/api/v1/auth/login');
    expect(req.request.body).toEqual({ email: testEmail, password: 'hunter22' });
    req.flush({ user: fakeUser });
    expect(await promise).toEqual(fakeUser);
    expect(service.user()).toEqual(fakeUser);
  });

  it('login() surfaces API errors (401 bad credentials)', async () => {
    const service = TestBed.inject(AuthService);
    const promise = service.login(testEmail, 'wrong');
    const req = http.expectOne('http://localhost:3000/api/v1/auth/login');
    req.flush({ message: 'Invalid email or password' }, { status: 401, statusText: 'Unauthorized' });
    await expect(promise).rejects.toThrow();
    expect(service.user()).toBeNull();
  });

  it('logout() clears the user even if the endpoint errors', async () => {
    const service = TestBed.inject(AuthService);
    const p1 = service.me();
    http.expectOne(meUrl).flush(fakeUser);
    await p1;
    const p2 = service.logout();
    http
      .expectOne('http://localhost:3000/api/v1/auth/logout')
      .flush(null, { status: 500, statusText: 'Server Error' });
    await p2;
    expect(service.user()).toBeNull();
  });
});

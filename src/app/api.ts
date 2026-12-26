import { HttpClient, HttpInterceptorFn, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap, tap, throwError } from 'rxjs';

export interface Patient { id?: string; assurance?: string; nom: string; prenom: string; date_naissance: string; telephone: string; }
export interface Medecin { id: number; nom: string; prenom: string; specialite: string; email?: string; }
export interface Dispo { jour: string; heureDebut: string; heureFin: string; }
const store = localStorage;
export type Role = 'MEDECIN' | 'PATIENT' | 'ADMIN';
function normalize(r: unknown) {
  const v = String(r ?? '').toUpperCase().replace('ROLE_', '');
  return v.startsWith('ADMIN') ? 'ADMIN' : v;
}
function claim(token?: string) {
  try { return JSON.parse(atob(token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role; } catch { return undefined; }
}

@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);
  private router = inject(Router);

  get role() { return store.getItem('role') as Role | null; }
  get uid() { return Number(store.getItem('uid')) || null; }

  login(email: string, password: string, role: Role) {
    this.clear();
    return forkJoin({
      med: this.http.post<any>('/api/auth/login', { email, password }).pipe(catchError(() => of(null))),
      dj: this.http.post<any>('/api/auth/token/', { username: email, password }).pipe(catchError(() => of(null))),
    }).pipe(map(({ med, dj }) => {
      const t = med?.token ?? med?.accessToken;
      if (t) store.setItem('med', t);
      if (dj?.access) { store.setItem('access', dj.access); store.setItem('refresh', dj.refresh); }
      if (!t && !dj?.access) { this.clear(); throw new Error('login'); }
      const server = med?.role ?? med?.user?.role ?? claim(t) ?? claim(dj?.access);
      if (server && normalize(server) !== role) { this.clear(); throw new Error('role'); }
      store.setItem('role', role);
      const id = med?.id ?? med?.user?.id;
      if (id) store.setItem('uid', String(id));
    }));
  }
  registerPatient(p: Patient) { this.clear(); return this.http.post('/api/patients/', p); }
  register(body: object) { return this.http.post('/api/auth/register/medecin', body); }
  refresh() {
    return this.http.post<any>('/api/auth/token/refresh/', { refresh: store.getItem('refresh') })
      .pipe(tap(r => store.setItem('access', r.access)));
  }
  clear() { ['med', 'access', 'refresh', 'role', 'uid'].forEach(k => store.removeItem(k)); }
  logout() { this.clear(); this.router.navigateByUrl('/login'); }

  patients(search: string, ordering: string, page: number) {
    const params = new HttpParams({ fromObject: { search, ordering, page } });
    return this.http.get<any>('/api/patients/', { params });
  }
  count() { return this.http.get<any>('/api/patients/count'); }
  patient(id: string) { return this.http.get<Patient>(`/api/patients/${id}/`); }
  save(p: Patient) {
    return p.id ? this.http.patch(`/api/patients/${p.id}/`, p) : this.http.post('/api/patients/', p);
  }
  remove(id: string) { return this.http.delete(`/api/patients/${id}/`); }
  medecins(specialite: string) {
    return this.http.get<Medecin[]>('/api/medecins', { params: specialite ? { specialite } : {} });
  }
  medecin(id: number) { return this.http.get<Medecin>(`/api/medecins/${id}`); }
  dispos(id: number) { return this.http.get<Dispo[]>(`/api/medecins/${id}/disponibilites`); }
  saveDispos(id: number, d: Dispo[]) { return this.http.put(`/api/medecins/${id}/disponibilites`, d); }
}

export const auth: HttpInterceptorFn = (req, next) => {
  const api = inject(Api);
  if (req.url.startsWith('/api/auth/')) return next(req);
  const django = req.url.startsWith('/api/patients');
  const withToken = () => {
    const t = store.getItem(django ? 'access' : 'med');
    return t ? req.clone({ setHeaders: { Authorization: `Bearer ${t}` } }) : req;
  };
  return next(withToken()).pipe(catchError(err => {
    if (!django || err.status !== 401 || !store.getItem('refresh')) return throwError(() => err);
    return api.refresh().pipe(
      catchError(e => { api.logout(); return throwError(() => e); }),
      switchMap(() => next(withToken())));
  }));
};
export const guard: CanActivateFn = route => {
  const api = inject(Api), router = inject(Router);
  if (!api.role) return router.parseUrl('/login');
  const roles: Role[] | undefined = route.data['roles'];
  return !roles || roles.includes(api.role) ? true : router.parseUrl('/');
};

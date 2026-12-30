import { HttpClient, HttpInterceptorFn, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, tap, throwError } from 'rxjs';

export interface Patient { id?: string; assurance?: string; nom: string; prenom: string; date_naissance: string; telephone: string; }
export interface Medecin { id: number; nom: string; prenom: string; specialite: string; email?: string; }
export interface Dispo { jour: string; heureDebut: string; heureFin: string; }
export interface RendezVous {
  id: number; patientId: string; medecinId: number; dateHeure: string;
  statut: 'CONFIRME' | 'ANNULE'; motif?: string | null;
}
export interface LigneOrdonnance { medicament: string; posologie: string; duree?: string; }
export interface Saisie { symptomes: string; diagnostic: string; notes?: string; ordonnance: LigneOrdonnance[]; }
export interface Consultation extends Saisie {
  _id: string; rendezVousId: number; patientId: string; medecinId: number;
  statut: 'EN_COURS' | 'TERMINEE'; dateFin?: string; createdAt?: string; updatedAt?: string;
}
const store = sessionStorage;
export type Role = 'MEDECIN' | 'PATIENT' | 'ADMIN' | 'RECEPTIONNISTE' | 'COMPTABLE';
@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);
  private router = inject(Router);

  get role() { return store.getItem('role') as Role | null; }
  get patientId() { return store.getItem('patientId'); }
  get uid() { return Number(store.getItem('uid')) || null; }

  login(email: string, motDePasse: string) {
    this.clear();
    return this.http.post<any>('/api/auth/login', { email, motDePasse }).pipe(tap(r => {
      store.setItem('token', r.token);
      store.setItem('role', r.role);
      if (r.patientId) store.setItem('patientId', r.patientId);
      if (r.medecinId) store.setItem('uid', String(r.medecinId));
    }));
  }
  registerPatient(body: object) { return this.http.post('/api/auth/register/patient', body); }
  register(body: object) { return this.http.post('/api/auth/register/medecin', body); }
  clear() { ['token', 'role', 'uid', 'patientId'].forEach(k => store.removeItem(k)); }
  logout() { this.clear(); this.router.navigateByUrl('/login'); }

  patients(search: string, ordering: string, page: number) {
    const params = new HttpParams({ fromObject: { search, ordering, page } });
    return this.http.get<any>('/api/patients/', { params });
  }
  count() { return this.http.get<any>('/api/patients/count/'); }
  patient(id: string) { return this.http.get<Patient>(`/api/patients/${id}/`); }
  save(p: Patient) {
    return p.id ? this.http.patch(`/api/patients/${p.id}/`, p) : this.http.post('/api/patients/', p);
  }
  remove(id: string) { return this.http.delete(`/api/patients/${id}/`); }
  medecins(specialite: string) {
    return this.http.get<Medecin[]>('/api/medecins', { params: specialite ? { specialite } : {} });
  }
  medecin(id: number) { return this.http.get<Medecin>(`/api/medecins/${id}`); }
  dispos(id: number) { return this.http.get<{ jour: string; creneau: string }[]>(`/api/medecins/${id}/disponibilites`).pipe(map(l => l.map(d => {
      const [heureDebut, heureFin] = d.creneau.split('-');
      return { jour: d.jour, heureDebut, heureFin } as Dispo;
    })));
  }
  saveDispos(id: number, d: Dispo[]) { return this.http.put(`/api/medecins/${id}/disponibilites`, d.map(x => ({ jour: x.jour, creneau: `${x.heureDebut}-${x.heureFin}` })));
  }

  // Rendez-vous : pour un médecin, le serveur ne renvoie que les siens
  rendezVousListe() { return this.http.get<RendezVous[]>('/api/rendezvous'); }
  rendezVous(id: number) { return this.http.get<RendezVous>(`/api/rendezvous/${id}`); }

  // Consultations : réservées au médecin, toujours limitées à celles du médecin connecté
  consultations(patientId?: string) {
    return this.http.get<Consultation[]>('/api/consultations', { params: patientId ? { patientId } : {} });
  }
  creerConsultation(rendezVousId: number, s: Saisie) { return this.http.post<Consultation>('/api/consultations', { rendezVousId, ...s }); }
  modifierConsultation(id: string, s: Saisie) { return this.http.put<Consultation>(`/api/consultations/${id}`, s); }
  terminerConsultation(id: string) { return this.http.put<Consultation>(`/api/consultations/${id}/terminer`, {}); }
}

export const auth: HttpInterceptorFn = (req, next) => {
  const api = inject(Api);
  if (req.url.startsWith('/api/auth/')) return next(req);
  const t = store.getItem('token');
  return next(t ? req.clone({ setHeaders: { Authorization: `Bearer ${t}` } }) : req).pipe(catchError(err => {
    if (err.status === 401) api.logout();
    return throwError(() => err);
  }));
};
export const guard: CanActivateFn = route => {
  const api = inject(Api), router = inject(Router);
  if (!api.role) return router.parseUrl('/login');
  const roles: Role[] | undefined = route.data['roles'];
  return !roles || roles.includes(api.role) ? true : router.parseUrl('/');
};

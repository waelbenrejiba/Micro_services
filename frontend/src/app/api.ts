import { HttpClient, HttpErrorResponse, HttpInterceptorFn, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';

// Tous les appels passent par la passerelle, avec ses propres chemins :
// /auth, /medecins, /rendezvous, /consultations, /factures et /api/patients
// (nginx en production, proxy.conf.json avec "ng serve").

export type Role = 'PATIENT' | 'RECEPTIONNISTE' | 'MEDECIN' | 'COMPTABLE' | 'ADMIN';
export interface Patient { id?: string; nom: string; prenom: string; date_naissance: string; telephone: string; assurance?: string; a_compte?: boolean; }
export interface Medecin { id: number; nom: string; specialite: string; }
export interface Dispo { jour: string; creneau: string; }
export interface RendezVous { id: number; patientId: string; medecinId: number; dateHeure: string; statut: 'CONFIRME' | 'ANNULE'; }
export interface Consultation { _id: string; rendezVousId: number; patientId: string; medecinId: number; symptomes: string; diagnostic: string; notes?: string; statut: 'EN_COURS' | 'TERMINEE'; createdAt: string; }
export interface Facture { id: number; consultationId: string; patientId: string; medecinId: number; montant: string; statut: 'NON_PAYEE' | 'PAYEE'; dateEmission: string; modePaiement?: string; }

const CLE = 'jeton';

/** Contenu du jeton (partie centrale du JWT), sans vérifier la signature : c'est le rôle du serveur. */
function claims(jeton: string | null): any {
  try { return JSON.parse(atob(jeton!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return {}; }
}

@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);
  private router = inject(Router);

  get jeton() { return localStorage.getItem(CLE); }
  /** Le rôle vient du claim "role" du jeton, jamais d'un choix de l'utilisateur. */
  get role(): Role | null { return claims(this.jeton).role ?? null; }
  get medecinId(): number | null { return claims(this.jeton).medecinId ?? null; }
  get patientId(): string | null { return claims(this.jeton).patientId ?? null; }

  /**
   * Deux services émettent des jetons : ms-medecin-service (médecin, comptable, admin)
   * puis ms-patient-service (patient, réception) si l'identifiant n'y est pas reconnu.
   * Les comptes de ms-medecin-service sont tous des e-mails : sans "@", on va directement au second.
   */
  async connecter(identifiant: string, motDePasse: string) {
    this.deconnecter(false);
    try {
      if (!identifiant.includes('@')) throw new HttpErrorResponse({ status: 401 });
      const r = await this.post<{ token: string }>('/auth/login', { email: identifiant, motDePasse });
      localStorage.setItem(CLE, r.token);
    } catch (e) {
      if (!(e instanceof HttpErrorResponse) || (e.status !== 401 && e.status !== 400)) throw e;
      const r = await this.post<{ access: string }>('/auth/token/', { username: identifiant, password: motDePasse });
      localStorage.setItem(CLE, r.access);
    }
  }
  deconnecter(versConnexion = true) {
    localStorage.removeItem(CLE);
    if (versConnexion) this.router.navigateByUrl('/connexion');
  }

  inscrirePatient(corps: object) { return this.post('/auth/register/patient', corps); }
  inscrireMedecin(corps: object) { return this.post('/auth/register/medecin', corps); }

  // Patients (jetons de ms-patient-service seulement : patient et réception)
  patients(search: string, page: number) {
    return this.get<{ results: Patient[]; next: string | null }>('/api/patients/', new HttpParams({ fromObject: { search, page } }));
  }
  /** Les 100 premières fiches, pour les listes de choix de la réception. */
  patientsPourChoix() {
    return this.get<{ results: Patient[] }>('/api/patients/', new HttpParams({ fromObject: { page_size: 100 } }));
  }
  nombrePatients() { return this.get<{ total_patients: number }>('/api/patients/count/'); }
  patient(id: string) { return this.get<Patient>(`/api/patients/${id}/`); }
  creerPatient(p: Patient) { return this.post<Patient>('/api/patients/', p); }
  creerCompte(id: string, email: string, motDePasse: string) { return this.post(`/api/patients/${id}/compte/`, { email, motDePasse }); }

  // Médecins
  medecins() { return this.get<Medecin[]>('/medecins'); }
  ajouterMedecin(nom: string, specialite: string) { return this.post<Medecin>('/medecins', { nom, specialite }); }
  dispos(id: number) { return this.get<Dispo[]>(`/medecins/${id}/disponibilites`); }
  enregistrerDispos(id: number, d: Dispo[]) { return this.put<Dispo[]>(`/medecins/${id}/disponibilites`, d); }

  // Rendez-vous
  rendezVous(filtre: { medecinId?: number }) {
    return this.get<RendezVous[]>('/rendezvous', new HttpParams({ fromObject: { ...filtre } }));
  }
  prendreRendezVous(corps: object) { return this.post<RendezVous>('/rendezvous', corps); }
  reporterRendezVous(id: number, corps: object) { return this.put<RendezVous>(`/rendezvous/${id}`, corps); }
  annulerRendezVous(id: number) { return this.delete(`/rendezvous/${id}`); }

  // Consultations (médecin)
  creerConsultation(corps: object) { return this.post<Consultation>('/consultations', corps); }
  historique(patientId: string) { return this.get<Consultation[]>(`/consultations/patient/${patientId}`); }
  modifierConsultation(id: string, corps: object) { return this.put<Consultation>(`/consultations/${id}`, corps); }
  terminerConsultation(id: string) { return this.put<Consultation>(`/consultations/${id}/terminer`, {}); }

  // Factures (un patient ne reçoit que les siennes)
  factures(statut: string) { return this.get<Facture[]>('/factures', new HttpParams({ fromObject: statut ? { statut } : {} })); }
  payer(id: number, modePaiement: string) { return this.put<Facture>(`/factures/${id}/paiement`, { modePaiement }); }

  // Les pages utilisent async/await : plus simple à lire que des abonnements imbriqués.
  private get<T>(url: string, params?: HttpParams) { return enPromesse(this.http.get<T>(url, { params })); }
  private post<T>(url: string, corps: object) { return enPromesse(this.http.post<T>(url, corps)); }
  private put<T>(url: string, corps: object) { return enPromesse(this.http.put<T>(url, corps)); }
  private delete(url: string) { return enPromesse(this.http.delete(url)); }
}

function enPromesse<T>(o: import('rxjs').Observable<T>): Promise<T> {
  return new Promise((ok, ko) => o.subscribe({ next: ok, error: ko }));
}

/** Ajoute le jeton ; sur 401 (jeton expiré ou refusé), retour à la connexion. */
export const jeton: HttpInterceptorFn = (req, next) => {
  if (req.url.startsWith('/auth/')) return next(req);
  const api = inject(Api), router = inject(Router);
  const t = api.jeton;
  return next(t ? req.clone({ setHeaders: { Authorization: `Bearer ${t}` } }) : req).pipe(catchError(e => {
    if (e.status === 401) {
      api.deconnecter(false);
      router.navigate(['/connexion'], { queryParams: { expire: 1 } });
    }
    return throwError(() => e);
  }));
};

/** Une page n'est ouverte qu'aux rôles listés dans sa route (data.roles). */
export const garde: CanActivateFn = route => {
  const api = inject(Api), router = inject(Router);
  if (!api.role) return router.parseUrl('/connexion');
  const roles: Role[] | undefined = route.data['roles'];
  return !roles || roles.includes(api.role) ? true : router.parseUrl('/');
};

/** Message lisible pour l'utilisateur, avec le texte renvoyé par le serveur quand il y en a un. */
export function messageErreur(e: unknown): string {
  if (!(e instanceof HttpErrorResponse)) return 'Erreur inattendue.';
  const c = e.error;
  let detail = '';
  if (typeof c === 'object' && c) {
    detail = c.detail ?? c.message ?? Object.entries(c).map(([k, v]) => `${k} : ${Array.isArray(v) ? v.join(' ') : v}`).join(' — ');
  }
  switch (e.status) {
    case 0: return 'Serveur injoignable : vérifiez que la pile Docker est démarrée.';
    case 401: return 'Session expirée ou identifiants incorrects : reconnectez-vous.';
    case 403: return 'Accès refusé' + (detail ? ' : ' + detail : '.');
    case 404: return 'Introuvable' + (detail ? ' : ' + detail : '.');
    case 409: return detail || 'Conflit : action impossible dans l’état actuel.';
    case 502: case 503: case 504: return 'Service indisponible pour le moment, réessayez dans un instant.' + (detail && e.status === 503 ? ' (' + detail + ')' : '');
    default: return detail || `Erreur du serveur (HTTP ${e.status}).`;
  }
}

/** Créneaux de 30 min proposés pour une date, à partir des disponibilités (mêmes règles que ms-rendezvous-service). */
export function creneauxDuJour(dispos: Dispo[], date: string): string[] {
  if (!date) return [];
  const jours = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const anglais = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  const [a, m, j] = date.split('-').map(Number);
  const numero = new Date(a, m - 1, j).getDay();
  const resultat: string[] = [];
  for (const d of dispos) {
    const jour = d.jour.trim();
    const memeJour = jour.toLowerCase() === jours[numero] || jour.toUpperCase() === anglais[numero]
      || jour === date || jour === `${String(j).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}`;
    if (!memeJour) continue;
    const bornes = [...d.creneau.matchAll(/(\d{1,2})\s*[:hH]\s*(\d{2})?/g)].map(x => Number(x[1]) * 60 + Number(x[2] ?? 0));
    if (!bornes.length) continue;
    const fin = bornes[1] ?? bornes[0] + 30;
    for (let t = Math.ceil(bornes[0] / 30) * 30; t + 30 <= fin; t += 30) {
      resultat.push(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
    }
  }
  return [...new Set(resultat)].sort();
}

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, Input, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, Medecin } from './api';

export interface RendezVous {
  id: number; patientId: string; medecinId: number; dateHeure: string;
  statut: 'CONFIRME' | 'ANNULE'; motif?: string | null;
}
interface Disponibilite { jour: string; creneau: string; }
interface Journee { date: string; heures: string[]; }

const JOURS = ['DIMANCHE', 'LUNDI', 'MARDI', 'MERCREDI', 'JEUDI', 'VENDREDI', 'SAMEDI'];
const DUREE = 30;             // minutes, comme dans ms-rendezvous-service
const HORIZON = 60;           // jours proposés à l'avance
const deux = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
const jourLong = (d: string) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** Une disponibilité vaut pour un jour de semaine ("LUNDI") ou pour une date ("2027-01-11", "11/01/2027"). */
function memeJour(jour: string, date: Date) {
  const j = jour.trim().toUpperCase();
  const [a, m, jj] = iso(date).split('-');
  return j === JOURS[date.getDay()] || j === `${a}-${m}-${jj}` || j === `${jj}/${m}/${a}`;
}

/** "09:00-12:00" donne 09:00, 09:30 ... 11:30 : la dernière visite doit finir avant la fin du créneau. */
function heuresDuCreneau(creneau: string) {
  const bornes = [...creneau.matchAll(/(\d{1,2})\s*[:h]\s*(\d{2})?/gi)].map(b => Number(b[1]) * 60 + Number(b[2] ?? 0));
  if (!bornes.length) return [];
  const debut = bornes[0], fin = bornes[1] ?? debut + DUREE, heures: string[] = [];
  for (let t = Math.ceil(debut / DUREE) * DUREE; t + DUREE <= fin; t += DUREE) heures.push(`${deux(Math.floor(t / 60))}:${deux(t % 60)}`);
  return heures;
}

/** Jours et heures encore à venir où le médecin est disponible. Le serveur refait toujours la vérification. */
export function calculerJournees(dispos: Disponibilite[], maintenant = new Date()): Journee[] {
  const journees: Journee[] = [];
  for (let i = 0; i <= HORIZON; i++) {
    const jour = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() + i);
    const date = iso(jour);
    const heures = new Set(dispos.filter(d => memeJour(d.jour, jour)).flatMap(d => heuresDuCreneau(d.creneau)));
    const aVenir = [...heures].filter(h => new Date(`${date}T${h}:00`) > maintenant).sort();
    if (aVenir.length) journees.push({ date, heures: aVenir });
  }
  return journees;
}

function message(e: HttpErrorResponse) {
  if (e.status === 401) return 'Session expirée, reconnectez-vous.';
  if (e.status === 403) return 'Votre compte n’a pas accès à cette action.';
  if (e.status === 0 || e.status >= 500) return e.error?.detail ?? 'Le service des rendez-vous ne répond pas. Réessayez dans quelques instants.';
  return e.error?.detail ?? 'La demande a été refusée.';
}

/** Bouton et formulaire affichés sur la fiche d'un médecin, pour un patient connecté. */
@Component({ selector: 'prendre-rendez-vous', standalone: true, imports: [FormsModule, RouterLink], template: `
@if (confirme) {
  <p role="status" class="ok"><b>Rendez-vous confirmé</b> avec le Dr. {{ medecin.nom }}, {{ jourLong(confirme.dateHeure) }} à {{ confirme.dateHeure.slice(11, 16) }}.</p>
  <a routerLink="/mes-rendez-vous">Voir mes rendez-vous</a>
} @else if (!ouvert) {
  <button (click)="ouvrir()">Prendre rendez-vous</button>
} @else {
  <form class="form rdv" #f="ngForm" (ngSubmit)="reserver()">
    <h2>Prendre rendez-vous avec le Dr. {{ medecin.nom }}</h2>
    @if (journees.length) {
      <label>Date
        <select name="date" [(ngModel)]="date" (ngModelChange)="heure = ''" required>
          <option value="" disabled>Choisir une date</option>
          @for (j of journees; track j.date) { <option [value]="j.date">{{ jourLong(j.date) }}</option> }
        </select></label>
      <label>Heure
        <select name="heure" [(ngModel)]="heure" [disabled]="!date" required>
          <option value="" disabled>{{ date ? 'Choisir une heure' : 'Choisissez d’abord une date' }}</option>
          @for (h of heures; track h) { <option [value]="h">{{ h }}</option> }
        </select></label>
      <label>Motif
        <input name="motif" [(ngModel)]="motif" required maxlength="255" placeholder="Ex. contrôle annuel"></label>
    } @else if (charge) { <p>Ce médecin n’a aucune disponibilité à venir.</p> }
    @else if (!erreur) { <p>Chargement des disponibilités…</p> }
    @if (erreur) { <div class="error" role="alert">{{ erreur }}</div> }
    <div class="bar">
      @if (journees.length) { <button [disabled]="f.invalid || !heure || !motif.trim() || envoi">{{ envoi ? 'Envoi…' : 'Confirmer' }}</button> }
      <button type="button" class="ghost" (click)="ouvert = false">Fermer</button>
    </div>
  </form>
}`,
styles: `:host{display:block;margin-top:20px}.rdv{max-width:420px}h2{margin:0}.bar{margin:0}.ok{color:var(--teal)}button:disabled{opacity:.6;cursor:default}` })
export class PrendreRendezVous {
  @Input({ required: true }) medecin!: Medecin;
  private http = inject(HttpClient);
  private api = inject(Api);
  ouvert = false; charge = false; envoi = false;
  date = ''; heure = ''; motif = ''; erreur = '';
  journees: Journee[] = [];
  confirme: RendezVous | null = null;
  jourLong = jourLong;

  get heures() { return this.journees.find(j => j.date === this.date)?.heures ?? []; }

  ouvrir() {
    this.ouvert = true; this.charge = false; this.erreur = ''; this.date = ''; this.heure = '';
    this.http.get<Disponibilite[]>(`/api/medecins/${this.medecin.id}/disponibilites`).subscribe({
      next: d => { this.journees = calculerJournees(d); this.charge = true; },
      error: e => this.erreur = message(e),
    });
  }

  reserver() {
    if (!this.api.patientId) { this.erreur = 'Déconnectez-vous puis reconnectez-vous pour prendre un rendez-vous.'; return; }
    this.erreur = ''; this.envoi = true;
    const demande = { patientId: this.api.patientId, medecinId: this.medecin.id, dateHeure: `${this.date}T${this.heure}:00`, motif: this.motif.trim() };
    this.http.post<RendezVous>('/api/rendezvous', demande).subscribe({
      next: r => { this.envoi = false; this.confirme = r; },
      error: e => { this.envoi = false; this.erreur = message(e); }, // 409 : créneau déjà pris
    });
  }
}

/** Page du patient : ses rendez-vous, avec annulation. */
@Component({ standalone: true, imports: [RouterLink], template: `
<h1>Mes rendez-vous</h1>
<div class="bar"><a class="bouton" routerLink="/medecins">Prendre un rendez-vous</a></div>
@if (info) { <p role="status">{{ info }}</p> }
@if (erreur) { <p class="error" role="alert">{{ erreur }}</p> }
<div class="panel"><table>
  <tr><th>Date</th><th>Heure</th><th>Médecin</th><th>Motif</th><th>Statut</th><th></th></tr>
  @for (r of liste; track r.id) {
    <tr><td><b>{{ jourLong(r.dateHeure) }}</b></td><td>{{ r.dateHeure.slice(11, 16) }}</td><td>{{ nom(r.medecinId) }}</td><td>{{ r.motif || '–' }}</td>
      <td><span class="statut" [class.annule]="r.statut === 'ANNULE'">{{ r.statut === 'ANNULE' ? 'Annulé' : aVenir(r) ? 'Confirmé' : 'Passé' }}</span></td>
      <td>@if (r.statut === 'CONFIRME' && aVenir(r)) { <button class="ghost danger" [disabled]="enCours === r.id" (click)="annuler(r)">Annuler</button> }</td></tr>
  } @empty { <tr><td colspan="6">{{ charge ? 'Aucun rendez-vous pour le moment.' : 'Chargement…' }}</td></tr> }
</table></div>`,
styles: `
.bouton{display:inline-block;padding:10px 18px;border-radius:8px;background:var(--teal);color:#fff;font-weight:700;text-decoration:none}
.statut{padding:4px 10px;border-radius:20px;background:#e0f2ef;color:var(--teal);font-weight:700;white-space:nowrap}
.statut.annule{background:#eef2f6;color:var(--muted)}` })
export class MesRendezVous implements OnInit {
  private http = inject(HttpClient);
  liste: RendezVous[] = []; medecins: Medecin[] = [];
  charge = false; erreur = ''; info = ''; enCours: number | null = null;
  jourLong = jourLong;

  ngOnInit() {
    this.charger();
    this.http.get<Medecin[]>('/api/medecins').subscribe({ next: m => this.medecins = m, error: () => {} }); // sinon, on affiche le numéro
  }
  charger() {
    this.http.get<RendezVous[]>('/api/rendezvous').subscribe({
      next: l => { this.liste = l; this.charge = true; this.erreur = ''; },
      error: e => { this.charge = true; this.erreur = message(e); },
    });
  }
  annuler(r: RendezVous) {
    if (!confirm(`Annuler le rendez-vous du ${jourLong(r.dateHeure)} à ${r.dateHeure.slice(11, 16)} ?`)) return;
    this.enCours = r.id; this.info = '';
    this.http.delete(`/api/rendezvous/${r.id}`).subscribe({
      next: () => { this.enCours = null; this.info = 'Rendez-vous annulé.'; this.charger(); },
      error: e => { this.enCours = null; this.erreur = message(e); },
    });
  }
  aVenir(r: RendezVous) { return new Date(r.dateHeure) > new Date(); }
  nom(id: number) { const m = this.medecins.find(x => x.id === id); return m ? `Dr. ${m.nom}` : `Médecin n° ${id}`; }
}

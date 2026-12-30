import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { Api, Consultation, Patient, RendezVous } from './api';

type Filtre = 'jour' | 'avenir' | 'tous';
const deux = (n: number) => String(n).padStart(2, '0');
const aujourdhui = () => { const d = new Date(); return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`; };
const jourLong = (d: string) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function message(e: HttpErrorResponse) {
  if (e.status === 401) return 'Session expirée, reconnectez-vous.';
  if (e.status === 403) return 'Votre compte n’a pas accès à cette page.';
  return e.error?.detail ?? e.error?.message ?? 'Le service des rendez-vous ne répond pas. Réessayez dans quelques instants.';
}

/** Page du médecin : ses rendez-vous (le serveur ne renvoie que les siens) et la consultation liée. */
@Component({ standalone: true, imports: [RouterLink], template: `
<h1>Mes rendez-vous</h1>
<p>Vos rendez-vous et l’état de chaque consultation. Une consultation peut commencer avant l’heure prévue.</p>
<div class="bar tabs" role="group" aria-label="Filtrer les rendez-vous">
  <button [class.on]="filtre === 'jour'" [attr.aria-pressed]="filtre === 'jour'" (click)="filtre = 'jour'">Aujourd’hui</button>
  <button [class.on]="filtre === 'avenir'" [attr.aria-pressed]="filtre === 'avenir'" (click)="filtre = 'avenir'">À venir</button>
  <button [class.on]="filtre === 'tous'" [attr.aria-pressed]="filtre === 'tous'" (click)="filtre = 'tous'">Tous</button>
</div>
@if (erreur) { <p class="error" role="alert">{{ erreur }}</p> }
@if (erreurConsultations) { <p class="error" role="alert">{{ erreurConsultations }}</p> }
<div class="panel"><table>
  <tr><th>Date</th><th>Heure</th><th>Patient</th><th>Motif</th><th>Statut</th><th></th></tr>
  @for (r of affiches; track r.id) {
    <tr><td><b>{{ jourLong(r.dateHeure) }}</b></td><td>{{ r.dateHeure.slice(11, 16) }}</td>
      <td>{{ nom(r.patientId) }}</td><td>{{ r.motif || '–' }}</td>
      <td><span class="statut" [class.annule]="r.statut === 'ANNULE'" [class.fini]="consultation(r)?.statut === 'TERMINEE'">{{ statut(r) }}</span></td>
      <td>@if (!erreurConsultations) {
        @if (consultation(r)?.statut === 'TERMINEE') { <a class="bouton ghost" [routerLink]="['/consultation', r.id]">Voir le rapport</a> }
        @else if (consultation(r)) { <a class="bouton" [routerLink]="['/consultation', r.id]">Reprendre</a> }
        @else if (r.statut === 'CONFIRME') { <a class="bouton" [routerLink]="['/consultation', r.id]">Consulter</a> }
      }</td></tr>
  } @empty { <tr><td colspan="6">{{ !charge ? 'Chargement…' : filtre === 'jour' ? 'Aucun rendez-vous aujourd’hui.' : filtre === 'avenir' ? 'Aucun rendez-vous à venir.' : 'Aucun rendez-vous pour le moment.' }}</td></tr> }
</table></div>`,
styles: `
.tabs{max-width:420px}
.bouton{display:inline-block;padding:8px 14px;border-radius:8px;background:var(--teal);color:#fff;font-weight:700;text-decoration:none;white-space:nowrap}
.bouton.ghost{background:#fff;color:var(--ink);border:1px solid var(--line)}
.statut{padding:4px 10px;border-radius:20px;background:#e0f2ef;color:var(--teal);font-weight:700;white-space:nowrap}
.statut.annule{background:#eef2f6;color:var(--muted)}
.statut.fini{background:#eef2f6;color:var(--ink)}` })
export class Planning implements OnInit {
  private api = inject(Api);
  liste: RendezVous[] = [];
  parRendezVous = new Map<number, Consultation>();
  patients = new Map<string, Patient | null>(); // null : appel échoué
  filtre: Filtre = 'tous'; // pas de page vide à l'ouverture
  charge = false; erreur = ''; erreurConsultations = '';
  jourLong = jourLong;

  ngOnInit() {
    this.api.rendezVousListe().subscribe({
      next: l => {
        this.liste = [...l].sort((a, b) => a.dateHeure.localeCompare(b.dateHeure));
        this.charge = true;
        // un seul appel par patient différent ; un échec n'empêche pas d'afficher la liste
        for (const id of new Set(l.map(r => r.patientId))) {
          this.api.patient(id).pipe(catchError(() => of(null))).subscribe(p => this.patients.set(id, p));
        }
      },
      error: e => { this.charge = true; this.erreur = message(e); },
    });
    this.api.consultations().subscribe({
      next: l => l.forEach(c => this.parRendezVous.set(c.rendezVousId, c)),
      error: () => this.erreurConsultations = 'L’état des consultations n’a pas pu être chargé : rechargez la page dans quelques instants.',
    });
  }

  get affiches() {
    const jour = aujourdhui(), maintenant = new Date();
    if (this.filtre === 'jour') return this.liste.filter(r => r.dateHeure.startsWith(jour));
    if (this.filtre === 'avenir') return this.liste.filter(r => new Date(r.dateHeure) >= maintenant);
    return this.liste;
  }
  consultation(r: RendezVous) { return this.parRendezVous.get(r.id); }
  nom(id: string) {
    if (!this.patients.has(id)) return '…';
    const p = this.patients.get(id);
    return p ? `${p.nom} ${p.prenom}` : 'Patient inconnu';
  }
  statut(r: RendezVous) {
    const c = this.consultation(r);
    if (c) return c.statut === 'TERMINEE' ? 'Consultation terminée' : 'Consultation en cours';
    return r.statut === 'ANNULE' ? 'Annulé' : 'Confirmé';
  }
}

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from './api';
import { telechargerPdf } from './facture-pdf';

export interface Facture {
  id: number; consultationId: string; rendezVousId: number; patientId: string; medecinId: number;
  montant: number; statut: 'NON_PAYEE' | 'PAYEE';
  dateEmission: string; datePaiement: string | null; modePaiement: string | null;
}

/**
 * Écran de ms-facturation-service.
 * COMPTABLE et ADMIN voient et encaissent toutes les factures ; un PATIENT lit seulement les siennes.
 * Il n'y a pas de bouton "créer" : une facture naît de l'événement Kafka "consultation-terminee".
 */
@Component({ standalone: true, imports: [FormsModule], template: `
<h1>{{ gestion ? 'Factures' : 'Mes factures' }}</h1>
<p>{{ gestion ? 'Une facture est créée automatiquement quand un médecin termine une consultation.'
              : 'Le paiement se fait auprès de la comptabilité.' }}</p>

<div class="grid">
  <div class="panel"><div class="chiffre">{{ nonPayees.length }}</div>{{ gestion ? 'à encaisser' : 'à payer' }} : <b>{{ dinars(total(nonPayees)) }}</b></div>
  <div class="panel"><div class="chiffre">{{ payees.length }}</div>{{ payees.length > 1 ? 'payées' : 'payée' }} : <b>{{ dinars(total(payees)) }}</b></div>
</div>

<div class="bar">
  <select aria-label="Filtrer par statut" [(ngModel)]="filtre">
    <option value="">Toutes les factures</option>
    <option value="NON_PAYEE">Non payées</option>
    <option value="PAYEE">Payées</option>
  </select>
  <button class="ghost" (click)="charger()">Actualiser</button>
</div>

@if (erreur) { <p class="error" role="alert">{{ erreur }}</p> }
@if (info) { <p role="status">{{ info }}</p> }

<div class="panel"><table>
  <tr><th>N°</th><th>Émise le</th><th>Consultation</th>@if (gestion) { <th>Patient</th> }<th>Montant</th><th>Statut</th>@if (gestion) { <th>Paiement</th> }<th>Document</th></tr>
  @for (f of affichees; track f.id) {
    <tr>
      <td><b>{{ f.id }}</b></td>
      <td>{{ date(f.dateEmission) }}</td>
      <td [title]="f.consultationId">{{ court(f.consultationId) }}</td>
      @if (gestion) { <td [title]="f.patientId">{{ court(f.patientId) }}</td> }
      <td><b>{{ dinars(f.montant) }}</b></td>
      <td><span class="statut" [class.payee]="f.statut === 'PAYEE'">{{ f.statut === 'PAYEE' ? 'Payée' : 'Non payée' }}</span>
        @if (f.datePaiement) { <br><small>{{ date(f.datePaiement) }}</small>@if (f.modePaiement) { <br><small>{{ libelle(f.modePaiement) }}</small> } }</td>
      @if (gestion) {
        <td>@if (f.statut === 'NON_PAYEE') {
          <div class="paiement">
            <select [attr.aria-label]="'Mode de paiement de la facture ' + f.id" [ngModel]="modes[f.id] || 'ESPECES'" (ngModelChange)="modes[f.id] = $event">
              @for (m of modesPossibles; track m.code) { <option [value]="m.code">{{ m.nom }}</option> }
            </select>
            <button [disabled]="enCours === f.id" (click)="payer(f)">Encaisser</button>
          </div>
        }</td>
      }
      <td><button class="ghost" [attr.aria-label]="'Télécharger la facture ' + f.id + ' en PDF'" (click)="pdf(f)">PDF</button></td>
    </tr>
  } @empty { <tr><td [attr.colspan]="gestion ? 8 : 6">{{ charge ? 'Aucune facture à afficher.' : 'Chargement…' }}</td></tr> }
</table></div>`,
styles: `
.chiffre{font-size:40px;font-weight:700}
.statut{padding:4px 10px;border-radius:20px;background:#fef3e2;color:#93480a;font-weight:700;white-space:nowrap}
.statut.payee{background:#e0f2ef;color:var(--teal)}
.paiement{display:flex;gap:8px;min-width:210px}
td:nth-child(n+3){white-space:nowrap}
th,td{padding:12px 8px}
button:disabled{opacity:.6;cursor:default}
small{color:var(--muted)}
` })
export class Factures implements OnDestroy {
  private http = inject(HttpClient);
  private api = inject(Api);

  readonly gestion = this.api.role === 'COMPTABLE' || this.api.role === 'ADMIN';
  readonly modesPossibles = [
    { code: 'ESPECES', nom: 'Espèces' }, { code: 'CARTE', nom: 'Carte' },
    { code: 'CHEQUE', nom: 'Chèque' }, { code: 'VIREMENT', nom: 'Virement' },
  ];

  factures: Facture[] = [];
  filtre = ''; erreur = ''; info = '';
  charge = false; enCours: number | null = null;
  modes: Record<number, string> = {};

  // Relit la liste toutes les 5 s : une facture créée par Kafka apparaît sans recharger la page
  private minuteur = setInterval(() => this.charger(), 5000);

  constructor() { this.charger(); }
  ngOnDestroy() { clearInterval(this.minuteur); }

  get nonPayees() { return this.factures.filter(f => f.statut === 'NON_PAYEE'); }
  get payees() { return this.factures.filter(f => f.statut === 'PAYEE'); }
  get affichees() { return this.filtre ? this.factures.filter(f => f.statut === this.filtre) : this.factures; }

  charger() {
    this.http.get<Facture[]>('/api/factures').subscribe({
      next: liste => { this.factures = liste; this.charge = true; this.erreur = ''; },
      error: e => { this.charge = true; this.erreur = this.message(e); },
    });
  }

  payer(f: Facture) {
    this.enCours = f.id; this.info = '';
    this.http.put<Facture>(`/api/factures/${f.id}/paiement`, { modePaiement: this.modes[f.id] || 'ESPECES' }).subscribe({
      next: () => { this.enCours = null; this.info = `Facture ${f.id} encaissée.`; this.charger(); },
      error: e => { this.enCours = null; this.charger(); this.info = this.message(e); },
    });
  }

  pdf(f: Facture) {
    this.info = '';
    telechargerPdf(f).catch(() => this.info = 'Le PDF n’a pas pu être créé. Rechargez la page et réessayez.');
  }

  private message(e: HttpErrorResponse) {
    if (e.status === 401) return 'Session expirée, reconnectez-vous.';
    if (e.status === 403) return 'Votre compte n’a pas accès à cette action.';
    if (e.status === 409) return e.error?.detail ?? 'Cette facture est déjà payée.';
    return 'Le service de facturation ne répond pas. Nouvel essai automatique dans quelques secondes.';
  }

  total(liste: Facture[]) { return liste.reduce((somme, f) => somme + f.montant, 0); }
  dinars(n: number) { return n.toLocaleString('fr-FR', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' DT'; }
  date(d: string) { return new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }); }
  court(id: string) { return id.length > 12 ? '…' + id.slice(-8) : id; }
  libelle(code: string) { return this.modesPossibles.find(m => m.code === code)?.nom.toLowerCase() ?? code; }
}

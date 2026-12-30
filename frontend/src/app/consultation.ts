import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { Api, Consultation, LigneOrdonnance, Medecin, Patient, RendezVous, Saisie } from './api';
import { RapportImpossible, telechargerRapport } from './rapport-pdf';

const jourLong = (d: string) => new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const dateHeure = (d: string) => new Date(d).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
const naissance = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('fr-FR', { dateStyle: 'long' });

/** Message du serveur : "message" pour ms-consultation-service, "detail" pour ms-rendezvous-service. */
function message(e: HttpErrorResponse) {
  if (e.status === 401) return 'Session expirée, reconnectez-vous.';
  const serveur = e.error?.message ?? e.error?.detail;
  if (serveur) return serveur;
  if (e.status === 403) return 'Votre compte n’a pas accès à cette action.';
  return 'Le service ne répond pas. Votre saisie est conservée : réessayez dans quelques instants.';
}

/** Écran du médecin : saisir la consultation d'un rendez-vous, la terminer, puis télécharger le rapport. */
@Component({ standalone: true, imports: [FormsModule, RouterLink], template: `
<p><a routerLink="/planning">← Mes rendez-vous</a></p>
<h1>Consultation</h1>
@if (erreurChargement) { <p class="error" role="alert">{{ erreurChargement }}</p> }
@if (rdv) {
  <div class="panel entete">
    <div><small>Patient</small><b>{{ patient ? patient.nom + ' ' + patient.prenom : patientCharge ? 'Patient inconnu' : '…' }}</b>
      @if (patient?.date_naissance) { <span>Né(e) le {{ naissance(patient!.date_naissance) }}</span> }</div>
    <div><small>Rendez-vous</small><b>{{ jourLong(rdv.dateHeure) }}</b><span>à {{ rdv.dateHeure.slice(11, 16) }}</span></div>
    <div><small>Motif</small><b>{{ rdv.motif || '–' }}</b></div>
  </div>
}
@if (erreur) { <p class="error" role="alert">{{ erreur }}</p> }
@if (info) { <p class="ok" role="status">{{ info }}</p> }

@if (pret && termine) {
  <div class="panel rapport">
    <div class="titre"><h2>Rapport de consultation</h2><span class="statut">Terminée le {{ dateHeure(consultation!.dateFin ?? consultation!.updatedAt ?? '') }}</span></div>
    <h3>Symptômes</h3><p class="texte">{{ consultation!.symptomes }}</p>
    <h3>Diagnostic</h3><p class="texte">{{ consultation!.diagnostic }}</p>
    @if (consultation!.notes?.trim()) { <h3>Notes</h3><p class="texte">{{ consultation!.notes }}</p> }
    @if (consultation!.ordonnance.length) {
      <h3>Ordonnance</h3>
      <table><tr><th>Médicament</th><th>Posologie</th><th>Durée</th></tr>
        @for (l of consultation!.ordonnance; track $index) { <tr><td>{{ l.medicament }}</td><td>{{ l.posologie }}</td><td>{{ l.duree || '–' }}</td></tr> }
      </table>
    }
    <div class="bar"><button [disabled]="pdfEnCours" (click)="pdf()">{{ pdfEnCours ? 'Création du PDF…' : 'Télécharger le rapport (PDF)' }}</button></div>
  </div>
} @else if (pret && rdv?.statut === 'ANNULE' && !consultation) {
  <p>Ce rendez-vous est annulé : aucune consultation n’est possible.</p>
} @else if (pret) {
  <form class="form panel" #f="ngForm" (ngSubmit)="enregistrer()">
    <p class="aide">{{ consultation ? 'Consultation en cours : vous pouvez enregistrer et revenir plus tard.' : 'Nouvelle consultation.' }} Les champs marqués * sont obligatoires.</p>
    <label>Symptômes *<textarea name="symptomes" rows="4" [(ngModel)]="saisie.symptomes" required maxlength="5000" [disabled]="envoi"></textarea></label>
    <label>Diagnostic *<textarea name="diagnostic" rows="3" [(ngModel)]="saisie.diagnostic" required maxlength="5000" [disabled]="envoi"></textarea></label>
    <label>Notes<textarea name="notes" rows="4" [(ngModel)]="saisie.notes" maxlength="10000" [disabled]="envoi"></textarea></label>
    <fieldset>
      <legend>Ordonnance</legend>
      @for (l of saisie.ordonnance; track l; let i = $index) {
        <div class="ligne">
          <label>Médicament *<input [name]="'medicament' + i" [(ngModel)]="l.medicament" required maxlength="200" [disabled]="envoi"></label>
          <label>Posologie *<input [name]="'posologie' + i" [(ngModel)]="l.posologie" required maxlength="200" [disabled]="envoi" placeholder="Ex. 1 comprimé matin et soir"></label>
          <label>Durée<input [name]="'duree' + i" [(ngModel)]="l.duree" maxlength="100" [disabled]="envoi" placeholder="Ex. 5 jours"></label>
          <button type="button" class="ghost danger" [attr.aria-label]="'Retirer la ligne ' + (i + 1)" [disabled]="envoi" (click)="saisie.ordonnance.splice(i, 1)">Retirer</button>
        </div>
      } @empty { <p>Aucun médicament prescrit.</p> }
      <button type="button" class="ghost" [disabled]="envoi" (click)="saisie.ordonnance.push({ medicament: '', posologie: '', duree: '' })">Ajouter un médicament</button>
    </fieldset>
    <div class="bar">
      <button [disabled]="f.invalid || incomplet || envoi">{{ envoi ? 'Envoi…' : 'Enregistrer' }}</button>
      <button type="button" class="fin" [disabled]="f.invalid || incomplet || envoi" (click)="terminer()">Terminer la consultation</button>
    </div>
  </form>
}

@if (pret && precedentes.length) {
  <div class="panel precedentes">
    <h2>Consultations précédentes de ce patient avec vous</h2>
    <table><tr><th>Date</th><th>Diagnostic</th></tr>
      @for (c of precedentes; track c._id) { <tr><td>{{ dateHeure(c.dateFin ?? c.createdAt ?? '') }}</td><td>{{ c.diagnostic }}@if (c.statut !== 'TERMINEE') { <small> (en cours)</small> }</td></tr> }
    </table>
  </div>
}`,
styles: `
.entete{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin-bottom:18px}
.entete div{display:grid;gap:2px}.entete small{color:var(--muted)}.entete span{color:var(--muted)}
textarea{font:inherit;padding:11px 12px;border:1px solid var(--line);border-radius:8px;width:100%;resize:vertical}
fieldset{border:1px solid var(--line);border-radius:8px;padding:14px;display:grid;gap:10px}
legend{font-weight:700;padding:0 6px}
fieldset > button{justify-self:start}
.ligne{display:grid;grid-template-columns:2fr 2fr 1fr auto;gap:8px;align-items:end}
.aide{margin:0}
.fin{background:var(--ink)}
button:disabled{opacity:.6;cursor:default}
.ok{color:var(--teal)}
.rapport h3{margin:18px 0 4px;color:var(--teal);font-size:15px}
.texte{white-space:pre-wrap;color:var(--ink);margin:0}
.titre{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}.titre h2{margin:0}
.statut{padding:4px 10px;border-radius:20px;background:#eef2f6;font-weight:700}
.precedentes{margin-top:20px}.precedentes h2{margin-top:0;font-size:18px}
@media(max-width:760px){.ligne{grid-template-columns:1fr}}` })
export class ConsultationPage implements OnInit {
  private api = inject(Api);
  private route = inject(ActivatedRoute);

  rendezVousId = Number(this.route.snapshot.paramMap.get('rendezVousId'));
  rdv: RendezVous | null = null;
  patient: Patient | null = null; patientCharge = false;
  medecin: Medecin | null = null;
  consultation: Consultation | null = null;
  precedentes: Consultation[] = [];
  saisie: Saisie = { symptomes: '', diagnostic: '', notes: '', ordonnance: [] };
  pret = false; envoi = false; pdfEnCours = false;
  erreurChargement = ''; erreur = ''; info = '';
  jourLong = jourLong; dateHeure = dateHeure; naissance = naissance;

  get termine() { return this.consultation?.statut === 'TERMINEE'; }
  /** Un champ obligatoire rempli seulement d'espaces compte comme vide. */
  get incomplet() {
    const s = this.saisie;
    return !s.symptomes.trim() || !s.diagnostic.trim() || s.ordonnance.some(l => !l.medicament.trim() || !l.posologie.trim());
  }

  ngOnInit() {
    if (this.api.uid) this.api.medecin(this.api.uid).pipe(catchError(() => of(null))).subscribe(m => this.medecin = m);
    this.api.rendezVous(this.rendezVousId).subscribe({
      error: e => this.erreurChargement = message(e),
      next: rdv => {
        this.rdv = rdv;
        this.api.patient(rdv.patientId).pipe(catchError(() => of(null)))
          .subscribe(p => { this.patient = p; this.patientCharge = true; });
        // consultations de ce patient avec ce médecin : celle du rendez-vous et les précédentes
        this.api.consultations(rdv.patientId).subscribe({
          error: e => this.erreurChargement = 'Les consultations n’ont pas pu être chargées. ' + message(e),
          next: liste => {
            const c = liste.find(x => x.rendezVousId === rdv.id) ?? null;
            if (c) this.afficher(c);
            this.precedentes = liste.filter(x => x.rendezVousId !== rdv.id);
            this.pret = true;
          },
        });
      },
    });
  }

  /** Enregistre la saisie : POST la première fois, PUT ensuite. Le statut reste EN_COURS. */
  enregistrer(ensuite?: (c: Consultation) => void) {
    if (this.envoi) return;
    this.erreur = ''; this.info = ''; this.envoi = true;
    const s = this.nettoyer();
    const envoi = this.consultation
      ? this.api.modifierConsultation(this.consultation._id, s)
      : this.api.creerConsultation(this.rendezVousId, s);
    envoi.subscribe({
      next: c => {
        this.consultation = c;
        if (ensuite) return ensuite(c);
        this.envoi = false;
        this.info = 'Consultation enregistrée. Vous pouvez revenir la compléter plus tard.';
      },
      error: e => { this.envoi = false; this.erreur = message(e); }, // la saisie reste dans le formulaire
    });
  }

  /** Enregistre d'abord ; si l'enregistrement échoue, la consultation n'est pas terminée. */
  terminer() {
    if (!confirm('Définitif : la consultation ne sera plus modifiable et la facture sera créée.\n\nTerminer la consultation ?')) return;
    this.enregistrer(c => this.api.terminerConsultation(c._id).subscribe({
      next: fini => { this.envoi = false; this.afficher(fini); this.info = 'Consultation terminée. La facture va être créée.'; },
      error: e => { this.envoi = false; this.erreur = 'La saisie est enregistrée, mais la consultation n’a pas pu être terminée : ' + message(e); },
    }));
  }

  pdf() {
    if (!this.consultation || !this.rdv) return;
    this.pdfEnCours = true; this.erreur = '';
    telechargerRapport({
      rendezVousId: this.rdv.id, dateRendezVous: this.rdv.dateHeure, motif: this.rdv.motif,
      consultation: this.consultation, patient: this.patient, medecin: this.medecin,
    }).catch(e => this.erreur = e instanceof RapportImpossible ? e.message : 'Le PDF n’a pas pu être créé. Rechargez la page et réessayez.')
      .finally(() => this.pdfEnCours = false);
  }

  private afficher(c: Consultation) {
    this.consultation = c;
    this.saisie = {
      symptomes: c.symptomes ?? '', diagnostic: c.diagnostic ?? '', notes: c.notes ?? '',
      ordonnance: (c.ordonnance ?? []).map(l => ({ medicament: l.medicament, posologie: l.posologie, duree: l.duree ?? '' })),
    };
  }

  private nettoyer(): Saisie {
    const ligne = (l: LigneOrdonnance) => ({ medicament: l.medicament.trim(), posologie: l.posologie.trim(), duree: l.duree?.trim() ?? '' });
    return {
      symptomes: this.saisie.symptomes.trim(), diagnostic: this.saisie.diagnostic.trim(), notes: this.saisie.notes?.trim() ?? '',
      ordonnance: this.saisie.ordonnance.map(ligne),
    };
  }
}

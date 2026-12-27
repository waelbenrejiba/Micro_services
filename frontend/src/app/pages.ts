import { Component, Input, OnChanges, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Api, Consultation, Dispo, Facture, Medecin, Patient, RendezVous, Role, creneauxDuJour, messageErreur } from './api';

/** "2026-12-29T09:00:00" -> "2026-12-29 09:00". Une date UTC (finit par Z, MongoDB) passe d'abord à l'heure locale. */
function date(iso?: string) {
  if (!iso) return '';
  if (iso.endsWith('Z')) { const d = new Date(iso); iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString(); }
  return iso.replace('T', ' ').slice(0, 16);
}
/** Date du jour à l'heure locale, au format AAAA-MM-JJ */
const aujourdhui = () => date(new Date().toISOString()).slice(0, 10);

/** Pages visibles par rôle (le serveur vérifie quand même chaque droit). */
export const MENU: Record<Role, { lien: string; titre: string }[]> = {
  PATIENT: [{ lien: '/rendez-vous', titre: 'Mes rendez-vous' }, { lien: '/facturation', titre: 'Mes factures' }, { lien: '/ma-fiche', titre: 'Ma fiche' }],
  RECEPTIONNISTE: [{ lien: '/patients', titre: 'Patients' }, { lien: '/rendez-vous', titre: 'Rendez-vous' }],
  MEDECIN: [{ lien: '/planning', titre: 'Mon planning' }, { lien: '/rendez-vous', titre: 'Mes rendez-vous' }, { lien: '/suivi-consultations', titre: 'Consultations' }],
  COMPTABLE: [{ lien: '/facturation', titre: 'Factures' }],
  ADMIN: [{ lien: '/equipe', titre: 'Médecins' }, { lien: '/facturation', titre: 'Factures' }],
};
const LIBELLE: Record<Role, string> = {
  PATIENT: 'Espace patient', RECEPTIONNISTE: 'Réception', MEDECIN: 'Espace médecin', COMPTABLE: 'Comptabilité', ADMIN: 'Administration',
};

@Component({ standalone: true, imports: [RouterOutlet, RouterLink, RouterLinkActive], template: `
<div class="shell"><nav><b>CHU Saint-Antoine</b>
  @for (m of menu; track m.lien) { <a [routerLink]="m.lien" routerLinkActive="on">{{ m.titre }}</a> }
  <button class="ghost" (click)="api.deconnecter()">Déconnexion</button></nav>
  <div class="content"><header><span>Portail hospitalier</span><span class="badge">{{ libelle }}</span></header>
    <main><router-outlet /></main></div></div>` })
export class Shell {
  api = inject(Api);
  menu = MENU[this.api.role!] ?? [];
  libelle = LIBELLE[this.api.role!] ?? '';
}

// ---------- Rendez-vous : patient (les siens), réception (tous), médecin (les siens, lecture) ----------
@Component({ standalone: true, imports: [FormsModule, RouterLink], template: `
<h1>{{ role === 'RECEPTIONNISTE' ? 'Rendez-vous' : 'Mes rendez-vous' }}</h1>
@if (msg) { <p class="error" role="alert">{{ msg }}</p> }
@if (info) { <p class="ok" role="status">{{ info }}</p> }

@if (role !== 'MEDECIN') {
<form class="panel form" (ngSubmit)="enregistrer()">
  <h2>{{ edition ? 'Reporter le rendez-vous n° ' + edition.id : 'Prendre un rendez-vous' }}</h2>
  @if (role === 'RECEPTIONNISTE') {
    <label>Patient<select name="pat" [(ngModel)]="f.patientId" required [disabled]="!!edition">
      <option value="">Choisir…</option>
      @for (p of patients; track p.id) { <option [value]="p.id">{{ p.nom }} {{ p.prenom }} ({{ p.date_naissance }})</option> }
    </select></label>
  }
  <label>Médecin<select name="med" [(ngModel)]="f.medecinId" (ngModelChange)="chargerDispos()" required>
    <option [ngValue]="null">Choisir…</option>
    @for (m of medecins; track m.id) { <option [ngValue]="m.id">Dr {{ m.nom }} — {{ m.specialite }}</option> }
  </select></label>
  <label>Date<input type="date" name="jour" [(ngModel)]="f.jour" (ngModelChange)="calculer()" [min]="minimum" required></label>
  <label>Créneau<select name="heure" [(ngModel)]="f.heure" required>
    <option value="">{{ creneaux.length ? 'Choisir…' : 'Aucun créneau ce jour-là' }}</option>
    @for (c of creneaux; track c) { <option [value]="c">{{ c }}</option> }
  </select></label>
  <div class="bar"><button [disabled]="envoi">{{ edition ? 'Reporter' : 'Réserver' }}</button>
    @if (edition) { <button type="button" class="ghost" (click)="nouveau()">Abandonner</button> }</div>
</form>
}

<div class="panel" style="margin-top:20px">
  @if (chargement) { <p>Chargement…</p> } @else {
  <table>
    <tr><th>N°</th><th>Date</th>@if (role !== 'PATIENT') { <th>Patient</th> }<th>Médecin</th><th>Statut</th><th></th></tr>
    @for (r of liste; track r.id) {
      <tr><td>{{ r.id }}</td><td>{{ date(r.dateHeure) }}</td>
        @if (role !== 'PATIENT') { <td>{{ nomPatient(r.patientId) }}</td> }
        <td>{{ nomMedecin(r.medecinId) }}</td><td>{{ r.statut === 'CONFIRME' ? 'Confirmé' : 'Annulé' }}</td>
        <td>@if (r.statut === 'CONFIRME') {
          @if (role === 'MEDECIN') { <a [routerLink]="['/suivi-consultations']" [queryParams]="{ rdv: r.id }">Consultation</a> }
          @else { <button class="ghost" (click)="reporter(r)">Reporter</button> <button class="ghost danger" (click)="annuler(r)">Annuler</button> }
        }</td></tr>
    } @empty { <tr><td colspan="6">Aucun rendez-vous.</td></tr> }
  </table>
  }
</div>` })
export class RendezVousPage {
  api = inject(Api); role = this.api.role; date = date;
  liste: RendezVous[] = []; medecins: Medecin[] = []; patients: Patient[] = []; dispos: Dispo[] = []; creneaux: string[] = [];
  f = { patientId: '', medecinId: null as number | null, jour: '', heure: '' };
  edition: RendezVous | null = null;
  minimum = aujourdhui();
  chargement = true; envoi = false; msg = ''; info = '';

  constructor() { this.charger(); }

  async charger() {
    this.chargement = true; this.msg = '';
    try {
      this.medecins = await this.api.medecins();
      // Seule la réception peut lire les fiches : ailleurs, on affiche l'identifiant du patient.
      if (this.role === 'RECEPTIONNISTE') this.patients = (await this.api.patientsPourChoix()).results;
      const liste = await this.api.rendezVous(this.role === 'MEDECIN' ? { medecinId: this.api.medecinId! } : {});
      this.liste = liste.sort((a, b) => a.dateHeure.localeCompare(b.dateHeure));
    } catch (e) { this.msg = messageErreur(e); }
    this.chargement = false;
  }
  nomMedecin(id: number) { const m = this.medecins.find(x => x.id === id); return m ? `Dr ${m.nom}` : `Médecin ${id}`; }
  nomPatient(id: string) { const p = this.patients.find(x => x.id === id); return p ? `${p.nom} ${p.prenom}` : id; }

  async chargerDispos() {
    this.dispos = [];
    try { if (this.f.medecinId) this.dispos = await this.api.dispos(this.f.medecinId); } catch (e) { this.msg = messageErreur(e); }
    this.calculer();
  }
  calculer() { this.creneaux = creneauxDuJour(this.dispos, this.f.jour); if (!this.creneaux.includes(this.f.heure)) this.f.heure = ''; }

  nouveau() { this.edition = null; this.f = { patientId: '', medecinId: null, jour: '', heure: '' }; this.creneaux = []; }
  async reporter(r: RendezVous) {
    this.edition = r; this.info = ''; this.msg = '';
    this.f = { patientId: r.patientId, medecinId: r.medecinId, jour: r.dateHeure.slice(0, 10), heure: r.dateHeure.slice(11, 16) };
    await this.chargerDispos();
  }
  async enregistrer() {
    this.msg = ''; this.info = ''; this.envoi = true;
    const corps = {
      patientId: this.role === 'PATIENT' ? this.api.patientId : this.f.patientId,
      medecinId: this.f.medecinId, dateHeure: `${this.f.jour}T${this.f.heure}:00`,
    };
    try {
      if (this.edition) await this.api.reporterRendezVous(this.edition.id, corps);
      else await this.api.prendreRendezVous(corps);
      this.info = this.edition ? 'Rendez-vous reporté.' : 'Rendez-vous enregistré.';
      this.nouveau();
      await this.charger();
    } catch (e) { this.msg = messageErreur(e); }
    this.envoi = false;
  }
  async annuler(r: RendezVous) {
    if (!confirm(`Annuler le rendez-vous du ${date(r.dateHeure)} ?`)) return;
    this.msg = ''; this.info = '';
    try { await this.api.annulerRendezVous(r.id); this.info = 'Rendez-vous annulé.'; await this.charger(); }
    catch (e) { this.msg = messageErreur(e); }
  }
}

// ---------- Ma fiche (patient, lecture seule) ----------
@Component({ standalone: true, template: `
<h1>Ma fiche</h1>
@if (msg) { <p class="error" role="alert">{{ msg }}</p> }
<div class="panel">
  @if (p) {
    <table>
      <tr><th>Nom</th><td>{{ p.nom }}</td></tr><tr><th>Prénom</th><td>{{ p.prenom }}</td></tr>
      <tr><th>Date de naissance</th><td>{{ p.date_naissance }}</td></tr><tr><th>Téléphone</th><td>{{ p.telephone }}</td></tr>
      <tr><th>Assurance</th><td>{{ p.assurance || '—' }}</td></tr><tr><th>Identifiant</th><td>{{ p.id }}</td></tr>
    </table>
    <p>Pour corriger une information, adressez-vous à la réception.</p>
  } @else if (!msg) { <p>Chargement…</p> }
</div>` })
export class MaFiche {
  api = inject(Api); p: Patient | null = null; msg = '';
  constructor() { this.api.patient(this.api.patientId!).then(p => this.p = p, e => this.msg = messageErreur(e)); }
}

// ---------- Patients (réception) ----------
@Component({ standalone: true, imports: [FormsModule], template: `
<h1>Patients</h1>
<p>{{ total }} fiche(s) enregistrée(s).</p>
<div class="bar">
  <input placeholder="Rechercher un patient" name="q" [(ngModel)]="search" (keyup.enter)="aller(1)">
  <button class="ghost" (click)="aller(1)">Rechercher</button>
  <button (click)="ouvrirFiche()">Nouvelle fiche</button>
</div>
@if (msg) { <p class="error" role="alert">{{ msg }}</p> }
@if (info) { <p class="ok" role="status">{{ info }}</p> }
<div class="panel">
  @if (chargement) { <p>Chargement…</p> } @else {
  <table>
    <tr><th>Patient</th><th>Naissance</th><th>Téléphone</th><th>Assurance</th><th>Compte</th></tr>
    @for (p of liste; track p.id) {
      <tr><td><b>{{ p.nom }}</b> {{ p.prenom }}</td><td>{{ p.date_naissance }}</td><td>{{ p.telephone }}</td><td>{{ p.assurance }}</td>
        <td>@if (p.a_compte) { Oui } @else { <button class="ghost" (click)="ouvrirCompte(p)">Créer le compte</button> }</td></tr>
    } @empty { <tr><td colspan="5">Aucun patient. Modifiez la recherche ou créez une fiche.</td></tr> }
  </table>
  }
</div>
<div class="bar"><button class="ghost" [disabled]="page === 1" (click)="aller(page - 1)">Précédent</button>
  <button class="ghost" [disabled]="!suite" (click)="aller(page + 1)">Suivant</button></div>

@if (fiche) {
  <form class="drawer form" #ff="ngForm" (ngSubmit)="creerFiche()">
    <h1>Nouvelle fiche</h1>
    <label>Nom<input name="n" [(ngModel)]="fiche.nom" required></label>
    <label>Prénom<input name="p" [(ngModel)]="fiche.prenom" required></label>
    <label>Date de naissance<input type="date" name="d" [(ngModel)]="fiche.date_naissance" required></label>
    <label>Téléphone<input name="t" [(ngModel)]="fiche.telephone" required></label>
    <label>Assurance<input name="a" [(ngModel)]="fiche.assurance"></label>
    @if (msgForm) { <p class="error" role="alert">{{ msgForm }}</p> }
    <button [disabled]="ff.invalid">Enregistrer</button><button type="button" class="ghost" (click)="fiche = null">Fermer</button>
  </form>
}
@if (compte) {
  <form class="drawer form" #cf="ngForm" (ngSubmit)="creerCompte()">
    <h1>Compte de {{ compte.prenom }} {{ compte.nom }}</h1>
    <p>Le patient pourra se connecter avec cet e-mail et voir ses rendez-vous, ses factures et sa fiche.</p>
    <label>E-mail<input type="email" name="e" [(ngModel)]="email" required></label>
    <label>Mot de passe<input type="password" name="m" [(ngModel)]="motDePasse" required></label>
    @if (msgForm) { <p class="error" role="alert">{{ msgForm }}</p> }
    <button [disabled]="cf.invalid">Créer le compte</button><button type="button" class="ghost" (click)="compte = null">Fermer</button>
  </form>
}` })
export class Patients {
  api = inject(Api);
  liste: Patient[] = []; total: number | string = '–'; search = ''; page = 1; suite = false;
  chargement = true; msg = ''; info = ''; msgForm = '';
  fiche: Patient | null = null; compte: Patient | null = null; email = ''; motDePasse = '';

  constructor() { this.aller(1); }
  async aller(page: number) {
    this.chargement = true; this.msg = '';
    try {
      const r = await this.api.patients(this.search, page);
      this.page = page; this.liste = r.results; this.suite = !!r.next;
      this.total = (await this.api.nombrePatients()).total_patients;
    } catch (e) { this.msg = messageErreur(e); }
    this.chargement = false;
  }
  ouvrirFiche() { this.msgForm = ''; this.fiche = { nom: '', prenom: '', date_naissance: '', telephone: '', assurance: '' }; }
  ouvrirCompte(p: Patient) { this.msgForm = ''; this.email = ''; this.motDePasse = ''; this.compte = p; }
  async creerFiche() {
    this.msgForm = '';
    try { await this.api.creerPatient(this.fiche!); this.fiche = null; this.info = 'Fiche créée.'; await this.aller(1); }
    catch (e) { this.msgForm = messageErreur(e); }
  }
  async creerCompte() {
    this.msgForm = '';
    try { await this.api.creerCompte(this.compte!.id!, this.email, this.motDePasse); this.compte = null; this.info = 'Compte créé.'; await this.aller(this.page); }
    catch (e) { this.msgForm = messageErreur(e); }
  }
}

// ---------- Disponibilités d'un médecin (planning du médecin, ou administrateur) ----------
@Component({ selector: 'app-dispos', standalone: true, imports: [FormsModule], template: `
@if (chargement) { <p>Chargement…</p> } @else {
  <p>Jour : un jour de la semaine (Lundi) ou une date (2027-01-11). Créneau : 09:00-12:00. Rendez-vous de 30 minutes.</p>
  @for (d of dispos; track $index; let i = $index) {
    <fieldset class="slot slot2">
      <input [name]="'j' + i" [(ngModel)]="d.jour" aria-label="Jour" placeholder="Lundi ou 2027-01-11">
      <input [name]="'c' + i" [(ngModel)]="d.creneau" aria-label="Créneau" placeholder="09:00-12:00">
      <button type="button" class="ghost" aria-label="Retirer le créneau" (click)="dispos.splice(i, 1)">✕</button>
    </fieldset>
  } @empty { <p>Aucune disponibilité publiée.</p> }
  @if (msg) { <p [class.error]="!ok" [class.ok]="ok" role="status">{{ msg }}</p> }
  <div class="bar"><button class="ghost" (click)="dispos.push({ jour: '', creneau: '09:00-12:00' })">Ajouter un créneau</button>
    <button (click)="enregistrer()">Enregistrer le planning</button></div>
}` })
export class EditeurDispos implements OnChanges {
  @Input({ required: true }) medecinId!: number;
  api = inject(Api); dispos: Dispo[] = []; chargement = true; msg = ''; ok = false;
  async ngOnChanges() {
    this.chargement = true; this.msg = '';
    try { this.dispos = await this.api.dispos(this.medecinId); } catch (e) { this.ok = false; this.msg = messageErreur(e); }
    this.chargement = false;
  }
  async enregistrer() {
    try { this.dispos = await this.api.enregistrerDispos(this.medecinId, this.dispos); this.ok = true; this.msg = 'Planning enregistré.'; }
    catch (e) { this.ok = false; this.msg = messageErreur(e); }
  }
}

@Component({ standalone: true, imports: [EditeurDispos], template: `
<h1>Mon planning</h1>
<div class="panel"><app-dispos [medecinId]="api.medecinId!" /></div>` })
export class Planning { api = inject(Api); }

// ---------- Médecins (administrateur) ----------
@Component({ standalone: true, imports: [FormsModule, EditeurDispos], template: `
<h1>Médecins</h1>
<form class="bar" #af="ngForm" (ngSubmit)="ajouter()">
  <input name="nom" placeholder="Nom" [(ngModel)]="nom" required>
  <input name="sp" placeholder="Spécialité" [(ngModel)]="specialite" required>
  <button [disabled]="af.invalid">Ajouter un médecin</button>
</form>
@if (msg) { <p [class.error]="!ok" [class.ok]="ok" role="status">{{ msg }}</p> }
@if (chargement) { <p>Chargement…</p> } @else {
<div class="grid">
  @for (m of liste; track m.id) {
    <button class="doc" [class.sel]="sel?.id === m.id" (click)="sel = m"><span class="avatar">{{ m.nom.charAt(0) }}</span><b>Dr {{ m.nom }}</b><br>{{ m.specialite }}</button>
  } @empty { <p>Aucun médecin.</p> }
</div>
}
@if (sel) { <div class="panel" style="margin-top:20px"><h2>Disponibilités du Dr {{ sel.nom }}</h2><app-dispos [medecinId]="sel.id" /></div> }` })
export class Equipe {
  api = inject(Api); liste: Medecin[] = []; sel: Medecin | null = null;
  nom = ''; specialite = ''; chargement = true; msg = ''; ok = false;
  constructor() { this.charger(); }
  async charger() {
    try { this.liste = await this.api.medecins(); } catch (e) { this.ok = false; this.msg = messageErreur(e); }
    this.chargement = false;
  }
  async ajouter() {
    try {
      const m = await this.api.ajouterMedecin(this.nom, this.specialite);
      this.ok = true; this.msg = `Dr ${m.nom} ajouté.`; this.nom = ''; this.specialite = '';
      await this.charger(); this.sel = this.liste.find(x => x.id === m.id) ?? null;
    } catch (e) { this.ok = false; this.msg = messageErreur(e); }
  }
}

// ---------- Consultations (médecin) ----------
@Component({ standalone: true, imports: [FormsModule], template: `
<h1>Consultations</h1>
@if (msg) { <p class="error" role="alert">{{ msg }}</p> }
@if (info) { <p class="ok" role="status">{{ info }}</p> }
<form class="panel form" #nf="ngForm" (ngSubmit)="creer()">
  <h2>Nouvelle consultation</h2>
  <label>Rendez-vous<select name="rdv" [(ngModel)]="n.rendezVousId" required>
    <option [ngValue]="null">Choisir…</option>
    @for (r of rendezVous; track r.id) { <option [ngValue]="r.id">N° {{ r.id }} — {{ date(r.dateHeure) }} — patient {{ r.patientId }}</option> }
  </select></label>
  <label>Symptômes<input name="s" [(ngModel)]="n.symptomes" required></label>
  <label>Diagnostic<input name="d" [(ngModel)]="n.diagnostic" required></label>
  <label>Notes<input name="no" [(ngModel)]="n.notes"></label>
  <button [disabled]="nf.invalid">Créer la consultation</button>
</form>

<div class="panel" style="margin-top:20px">
  <h2>Historique d’un patient</h2>
  <div class="bar"><select name="pat" [(ngModel)]="patientId" (ngModelChange)="chargerHistorique()" aria-label="Patient">
    <option value="">Choisir un patient…</option>
    @for (p of patientsVus; track p) { <option [value]="p">{{ p }}</option> }
  </select></div>
  <p>Le service patient n’accepte pas les jetons des médecins : le patient est désigné par son identifiant.</p>
  @if (chargement) { <p>Chargement…</p> } @else if (patientId) {
  <table>
    <tr><th>Date</th><th>Rendez-vous</th><th>Symptômes</th><th>Diagnostic</th><th>Notes</th><th>Statut</th><th></th></tr>
    @for (c of historique; track c._id) {
      @if (edition?._id === c._id) {
        <tr><td>{{ date(c.createdAt) }}</td><td>{{ c.rendezVousId }}</td>
          <td><input name="es" [(ngModel)]="e.symptomes" aria-label="Symptômes"></td><td><input name="ed" [(ngModel)]="e.diagnostic" aria-label="Diagnostic"></td>
          <td><input name="en" [(ngModel)]="e.notes" aria-label="Notes"></td><td>En cours</td>
          <td><button (click)="modifier()">Enregistrer</button> <button class="ghost" (click)="edition = null">Annuler</button></td></tr>
      } @else {
        <tr><td>{{ date(c.createdAt) }}</td><td>{{ c.rendezVousId }}</td><td>{{ c.symptomes }}</td><td>{{ c.diagnostic }}</td><td>{{ c.notes }}</td>
          <td>{{ c.statut === 'TERMINEE' ? 'Terminée' : 'En cours' }}</td>
          <td>@if (c.statut === 'EN_COURS' && c.medecinId === api.medecinId) {
            <button class="ghost" (click)="editer(c)">Modifier</button> <button (click)="terminer(c)">Terminer</button> }</td></tr>
      }
    } @empty { <tr><td colspan="7">Aucune consultation pour ce patient.</td></tr> }
  </table>
  }
</div>` })
export class Consultations {
  api = inject(Api); date = date;
  rendezVous: RendezVous[] = []; patientsVus: string[] = []; historique: Consultation[] = [];
  n = { rendezVousId: null as number | null, symptomes: '', diagnostic: '', notes: '' };
  patientId = ''; edition: Consultation | null = null; e = { symptomes: '', diagnostic: '', notes: '' };
  chargement = false; msg = ''; info = '';

  constructor() {
    const rdv = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('rdv'));
    this.api.rendezVous({ medecinId: this.api.medecinId! }).then(liste => {
      this.rendezVous = liste.filter(r => r.statut === 'CONFIRME').sort((a, b) => a.dateHeure.localeCompare(b.dateHeure));
      this.patientsVus = [...new Set(liste.map(r => r.patientId))];
      const choisi = this.rendezVous.find(r => r.id === rdv);
      if (choisi) { this.n.rendezVousId = choisi.id; this.patientId = choisi.patientId; this.chargerHistorique(); }
    }, e => this.msg = messageErreur(e));
  }
  async chargerHistorique() {
    this.edition = null; this.historique = [];
    if (!this.patientId) return;
    this.chargement = true;
    try { this.historique = await this.api.historique(this.patientId); } catch (e) { this.msg = messageErreur(e); }
    this.chargement = false;
  }
  async creer() {
    this.msg = ''; this.info = '';
    try {
      const c = await this.api.creerConsultation(this.n);
      this.info = 'Consultation créée.'; this.n = { rendezVousId: null, symptomes: '', diagnostic: '', notes: '' };
      this.patientId = c.patientId; await this.chargerHistorique();
    } catch (e) { this.msg = messageErreur(e); }
  }
  editer(c: Consultation) { this.edition = c; this.e = { symptomes: c.symptomes, diagnostic: c.diagnostic, notes: c.notes ?? '' }; }
  async modifier() {
    this.msg = ''; this.info = '';
    try { await this.api.modifierConsultation(this.edition!._id, this.e); this.info = 'Consultation modifiée.'; await this.chargerHistorique(); }
    catch (e) { this.msg = messageErreur(e); }
  }
  async terminer(c: Consultation) {
    this.msg = ''; this.info = '';
    try { await this.api.terminerConsultation(c._id); this.info = 'Consultation terminée : la facture sera créée par la facturation.'; await this.chargerHistorique(); }
    catch (e) { this.msg = messageErreur(e); }
  }
}

// ---------- Factures (comptable et administrateur : toutes, paiement ; patient : les siennes, lecture) ----------
@Component({ standalone: true, imports: [FormsModule], template: `
<h1>{{ lecture ? 'Mes factures' : 'Factures' }}</h1>
<div class="bar"><select name="statut" [(ngModel)]="statut" (ngModelChange)="charger()" aria-label="Statut">
  <option value="">Tous les statuts</option><option value="NON_PAYEE">Non payées</option><option value="PAYEE">Payées</option>
</select></div>
@if (msg) { <p class="error" role="alert">{{ msg }}</p> }
@if (info) { <p class="ok" role="status">{{ info }}</p> }
<div class="panel">
  @if (chargement) { <p>Chargement…</p> } @else {
  <table>
    <tr><th>N°</th><th>Émise le</th>@if (!lecture) { <th>Patient</th> }<th>Montant</th><th>Statut</th><th>Paiement</th></tr>
    @for (f of liste; track f.id) {
      <tr><td>{{ f.id }}</td><td>{{ date(f.dateEmission) }}</td>@if (!lecture) { <td>{{ f.patientId }}</td> }
        <td>{{ f.montant }} DT</td><td>{{ f.statut === 'PAYEE' ? 'Payée' : 'Non payée' }}</td>
        <td>@if (f.statut === 'PAYEE') { {{ f.modePaiement }} } @else if (!lecture) {
          <select [name]="'mode' + f.id" [(ngModel)]="modes[f.id]" aria-label="Mode de paiement">
            @for (m of modesPossibles; track m) { <option [value]="m">{{ m }}</option> }
          </select> <button (click)="payer(f)">Payer</button> }</td></tr>
    } @empty { <tr><td colspan="6">Aucune facture.</td></tr> }
  </table>
  }
</div>
@if (!lecture) { <p>Le service patient n’accepte pas les jetons du personnel administratif : le patient est désigné par son identifiant.</p> }` })
export class Factures {
  api = inject(Api); date = date;
  lecture = this.api.role === 'PATIENT';
  liste: Facture[] = []; statut = ''; modes: Record<number, string> = {};
  modesPossibles = ['ESPECES', 'CARTE', 'CHEQUE', 'VIREMENT'];
  chargement = true; msg = ''; info = '';
  constructor() { this.charger(); }
  async charger() {
    this.chargement = true; this.msg = '';
    try { this.liste = await this.api.factures(this.statut); this.liste.forEach(f => this.modes[f.id] ??= 'CARTE'); }
    catch (e) { this.msg = messageErreur(e); }
    this.chargement = false;
  }
  async payer(f: Facture) {
    this.msg = ''; this.info = '';
    try { await this.api.payer(f.id, this.modes[f.id]); this.info = `Facture ${f.id} payée.`; await this.charger(); }
    catch (e) { this.msg = messageErreur(e); }
  }
}

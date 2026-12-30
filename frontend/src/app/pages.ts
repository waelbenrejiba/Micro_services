import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Api, Dispo, Medecin, Patient } from './api';
import { PrendreRendezVous } from './rendezvous';

@Component({ standalone: true, imports: [FormsModule], template: `
<div class="auth">
  <section class="hero"><b>CHU Saint-Antoine</b>
    <div><small>Système d’information hospitalier unifié</small>
      <h2>Patients, médecins et disponibilités dans un seul portail</h2>
      <p>Retrouvez un dossier, trouvez un spécialiste et ajustez un planning.</p></div>
    <small>Accès réservé au personnel autorisé</small></section>
  @if (inscription) {
  <form class="form" #pf="ngForm" (ngSubmit)="inscrire()">
    <h1>Inscription patient</h1>
    <label>Nom<input name="nom" [(ngModel)]="p.nom" required maxlength="100"></label>
    <label>Prénom<input name="prenom" [(ngModel)]="p.prenom" required maxlength="100"></label>
    <label>Date de naissance<input type="date" name="dn" [(ngModel)]="p.date_naissance" required></label>
    <label>Téléphone<input type="tel" name="tel" [(ngModel)]="p.telephone" required pattern="\\+?[0-9\\s\\(\\)\\-]{8,20}" placeholder="+216 00 000 000"></label>
    <label>Assurance (facultatif)<input name="as" [(ngModel)]="p.assurance" maxlength="150"></label>
    <label>Adresse e-mail<input type="email" name="mail" [(ngModel)]="compte.email" required></label>
    <label>Mot de passe (8 caractères min.)<input type="password" name="mdp" [(ngModel)]="compte.motDePasse" required minlength="8" maxlength="72"></label>
    @if (msg) { <div role="status">{{ msg }}</div> }
    <button [disabled]="pf.invalid">S’inscrire</button>
    <button type="button" class="ghost" (click)="inscription = false; msg = ''">Retour à la connexion</button>
  </form>
  } @else {
  <form class="form" (ngSubmit)="submit()">
    <h1>{{ signup ? 'Créer un compte médecin' : 'Connexion au portail' }}</h1>
    @if (signup) {
      <label>Nom<input name="nom" [(ngModel)]="f.nom" required></label>
      <label>Code médecin<input name="code" type="password" [(ngModel)]="f.code" required></label>
      <label>Spécialité<input name="sp" [(ngModel)]="f.specialite" required></label>
    }
    <label>Adresse e-mail<input name="email" [(ngModel)]="f.email" required></label>
    <label>Mot de passe<input name="pw" type="password" [(ngModel)]="f.password" required></label>
    @if (msg) { <div class="error" role="alert">{{ msg }}</div> }
    <button>{{ signup ? 'Créer le compte' : 'Accéder au portail' }}</button>
      <button type="button" class="ghost" (click)="signup = !signup; msg = ''">{{ signup ? 'J’ai déjà un compte' : 'Inscription médecin' }}</button>
      <button type="button" class="ghost" (click)="inscription = true; msg = ''">S’inscrire en tant que patient</button>
  </form>
  }
</div>` })
export class Login {
  api = inject(Api); router = inject(Router);
  signup = false; msg = '';
  f = { nom: '', specialite: '', code: '', email: '', password: '' };
  compte = { email: '', motDePasse: '' };
  inscription = false;
  p: Patient = { nom: '', prenom: '', date_naissance: '', telephone: '', assurance: '' };
  inscrire() {
    this.msg = 'Envoi en cours…';
    this.api.registerPatient({ ...this.p, ...this.compte }).subscribe({
      next: () => { this.msg = 'Inscription enregistrée.'; this.p = { nom: '', prenom: '', date_naissance: '', telephone: '', assurance: '' }; },
      error: e => this.msg = e.status === 409 ? 'Email déjà utilisé.' : 'Inscription refusée ou service indisponible.' });
  }
  submit() {
    this.msg = '';
    if (this.signup) this.api.register({ ...this.f, motDePasse: this.f.password }).subscribe({
      next: () => { this.signup = false; },
      error: () => this.msg = 'Inscription refusée. Vérifiez les champs.' });
    else this.api.login(this.f.email, this.f.password).subscribe({
      next: () => this.router.navigateByUrl('/'),
      error: e => this.msg = e.status === 429 ? 'Trop d’essais, réessayez plus tard.' : 'Connexion impossible. Vérifiez vos identifiants.' });
  }
}

@Component({ standalone: true, imports: [RouterOutlet, RouterLink, RouterLinkActive], template: `
<div class="shell"><nav><b>CHU Saint-Antoine</b>
  <a routerLink="/" routerLinkActive="on" [routerLinkActiveOptions]="{exact:true}">Accueil</a>
  @if (api.role !== 'PATIENT' && api.role !== 'COMPTABLE') { <a routerLink="/patients" routerLinkActive="on">Patients</a> }
  <a routerLink="/medecins" routerLinkActive="on">Médecins</a>
  @if (api.role === 'PATIENT') { <a routerLink="/mes-rendez-vous" routerLinkActive="on">Mes rendez-vous</a> }
  @if (api.role === 'MEDECIN') { <a routerLink="/planning" routerLinkActive="on">Mes rendez-vous</a> }
  @if (api.role === 'COMPTABLE' || api.role === 'ADMIN' || api.role === 'PATIENT') { <a routerLink="/factures" routerLinkActive="on">Factures</a> }
  <button class="ghost" (click)="api.logout()">Déconnexion</button></nav>
  <div class="content"><header><span>Portail hospitalier</span><span class="badge">{{ api.role === 'RECEPTIONNISTE' ? 'Réception' : api.role === 'ADMIN' ? 'Administration' : api.role === 'PATIENT' ? 'Espace patient' : api.role === 'COMPTABLE' ? 'Comptabilité' : 'Espace médecin' }}</span></header>
    <main><router-outlet /></main></div></div>` })
export class Shell { api = inject(Api); }

@Component({ standalone: true, imports: [RouterLink], template: `
<div class="banner"><div><h1>{{ api.role === 'PATIENT' ? 'Trouvez votre médecin' : 'Vue d’ensemble' }}</h1>
  <p>{{ api.role === 'PATIENT' ? 'Consultez les spécialistes et leurs disponibilités.' : 'Les patients et les médecins de votre établissement.' }}</p></div>
  <img src="hopital.jpg" alt="Bâtiment de l’hôpital"></div>
<div class="grid">
  @if (api.role !== 'PATIENT' && api.role !== 'COMPTABLE') { <div class="panel"><div class="stat">{{ total }}</div>patients enregistrés<p><a routerLink="/patients">Gérer les patients</a></p></div> }
  <div class="panel"><div class="stat">{{ docs }}</div>médecins référencés<p><a routerLink="/medecins">Voir les disponibilités</a></p></div>
</div>` })
export class Home {
  total: number | string = '–'; docs: number | string = '–';
  api = inject(Api);
  constructor() {
    const api = this.api;
    if (api.role !== 'PATIENT' && api.role !== 'COMPTABLE') api.count().subscribe(r => this.total = r.total_patients);
    api.medecins('').subscribe(r => this.docs = r.length);
  }
}

@Component({ standalone: true, imports: [FormsModule], template: `
<h1>Patients</h1>
<div class="bar">
  <input placeholder="Rechercher un patient" [(ngModel)]="search" (keyup.enter)="go(1)">
  <select [(ngModel)]="ordering" (change)="go(1)"><option value="nom">Nom A à Z</option><option value="-nom">Nom Z à A</option></select>
  <button class="ghost" (click)="go(1)">Rechercher</button>
  @if (api.role !== 'MEDECIN') { <button (click)="edit = blank()">Ajouter un patient</button> }
</div>
@if (msg) { <p class="error" role="alert">{{ msg }}</p> }
<div class="panel"><table>
  <tr><th>Patient</th><th>Naissance</th><th>Téléphone</th><th></th></tr>
  @for (p of list; track p.id) {
    <tr><td><b>{{ p.nom }}</b> {{ p.prenom }}</td><td>{{ p.date_naissance }}</td><td>{{ p.telephone }}</td>
    <td><button class="ghost" (click)="open(p)">Ouvrir</button> @if (api.role === 'ADMIN') { <button class="ghost danger" (click)="del(p)">Supprimer</button> }</td></tr>
  } @empty { <tr><td colspan="4">Aucun patient. Modifiez la recherche ou ajoutez-en un.</td></tr> }
</table></div>
<div class="bar"><button class="ghost" [disabled]="page === 1" (click)="go(page - 1)">Précédent</button>
  <button class="ghost" [disabled]="!more" (click)="go(page + 1)">Suivant</button></div>
@if (edit) {
  <form class="drawer form" (ngSubmit)="save()">
    <h1>{{ edit.id ? 'Dossier patient' : 'Nouveau patient' }}</h1>
    <label>Nom<input name="n" [(ngModel)]="edit.nom" required></label>
    <label>Prénom<input name="p" [(ngModel)]="edit.prenom" required></label>
    <label>Date de naissance<input type="date" name="d" [(ngModel)]="edit.date_naissance"></label>
    <label>Téléphone<input name="t" [(ngModel)]="edit.telephone"></label>
    <label>Assurance<input name="a" [(ngModel)]="edit.assurance"></label>
    @if (api.role !== 'MEDECIN') { <button>Enregistrer</button> }<button type="button" class="ghost" (click)="edit = null">Fermer</button>
  </form>
}` })
export class Patients {
  api = inject(Api);
  list: Patient[] = []; edit: Patient | null = null;
  search = ''; ordering = 'nom'; page = 1; more = false; msg = '';
  constructor() { this.go(1); }
  blank(): Patient { return { nom: '', prenom: '', date_naissance: '', telephone: '' }; }
  fail = () => this.msg = 'L’opération a échoué. Vérifiez votre accès et le serveur patients.';
  go(page: number) {
    this.msg = '';
    this.api.patients(this.search, this.ordering, page).subscribe({ error: this.fail, next: r => {
      this.page = page; this.list = r.results ?? r; this.more = !!r.next; } });
  }
  open(p: Patient) { this.api.patient(p.id!).subscribe({ next: d => this.edit = d, error: this.fail }); }
  save() { this.api.save(this.edit!).subscribe({ error: this.fail, next: () => { this.edit = null; this.go(this.page); } }); }
  del(p: Patient) {
    if (confirm(`Supprimer ${p.prenom} ${p.nom} ?`)) this.api.remove(p.id!).subscribe({ error: this.fail, next: () => this.go(1) });
  }
}

@Component({ standalone: true, imports: [FormsModule, PrendreRendezVous], template: `
<h1>Médecins</h1>
<div class="bar"><input placeholder="Spécialité, ex. Cardiologie" [(ngModel)]="sp" (keyup.enter)="load()"><button (click)="load()">Filtrer</button></div>
@if (msg) { <p role="status">{{ msg }}</p> }
<div class="grid">
  @for (m of list; track m.id) {
    <button class="doc" [class.sel]="sel?.id === m.id" (click)="pick(m)"><span class="avatar">{{ m.nom?.charAt(0) }}</span><b>Dr. {{ m.nom }}</b><br>{{ m.specialite }}</button>
  } @empty { <p>Aucun médecin pour cette spécialité.</p> }
</div>
@if (sel) {
  <div class="panel" style="margin-top:20px"><h2>Disponibilités du Dr. {{ sel.nom }}</h2>
    @for (d of slots; track d; let i = $index) {
      <fieldset class="slot" [disabled]="!canEdit">
        <select [(ngModel)]="d.jour">@for (j of jours; track j) { <option>{{ j }}</option> }</select>
        <input type="time" [(ngModel)]="d.heureDebut"><input type="time" [(ngModel)]="d.heureFin">
        <button class="ghost" aria-label="Retirer le créneau" (click)="slots.splice(i, 1)">✕</button>
      </fieldset>
    } @empty { <p>Aucune disponibilité publiée.</p>
    }
    @if (canEdit) { <div class="bar"><button class="ghost" (click)="add()">Ajouter un créneau</button><button (click)="save()">Enregistrer le planning</button></div> }
    @if (api.role === 'PATIENT') { <prendre-rendez-vous [medecin]="sel" /> }
  </div>
}` })
export class Medecins {
  api = inject(Api);
  list: Medecin[] = []; sel: Medecin | null = null; slots: Dispo[] = []; sp = ''; msg = '';
  jours = ['LUNDI', 'MARDI', 'MERCREDI', 'JEUDI', 'VENDREDI', 'SAMEDI', 'DIMANCHE'];
  get canEdit() {
    return this.api.role === 'MEDECIN' && this.api.uid === this.sel?.id;
  }
  constructor() { this.load(); }
  fail = () => this.msg = 'L’opération a échoué. Vérifiez le serveur médecins.';
  load() { this.msg = ''; this.api.medecins(this.sp).subscribe({ next: r => this.list = r, error: this.fail }); }
  pick(m: Medecin) {
    this.sel = null; this.slots = []; this.msg = '';
    this.api.medecin(m.id).subscribe({ error: this.fail, next: d => {
      this.api.dispos(m.id).subscribe({ error: this.fail, next: s => { this.sel = d; this.slots = s; } }); } });
  }
  add() { this.slots.push({ jour: 'LUNDI', heureDebut: '09:00', heureFin: '12:00' }); }
  save() { this.api.saveDispos(this.sel!.id, this.slots).subscribe({ error: this.fail, next: () => this.msg = 'Planning enregistré.' }); }
}

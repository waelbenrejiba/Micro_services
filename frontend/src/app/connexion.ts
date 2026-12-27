import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Api, messageErreur } from './api';

/** Connexion, inscription patient et inscription médecin. */
@Component({ standalone: true, imports: [FormsModule], template: `
<div class="auth">
  <section class="hero"><b>CHU Saint-Antoine</b>
    <div><small>Système d’information hospitalier unifié</small>
      <h2>Rendez-vous, consultations et factures dans un seul portail</h2>
      <p>Patients, réception, médecins, comptabilité et administration.</p></div>
    <small>Les données affichées sont des données de démonstration</small></section>

  @if (mode === 'connexion') {
  <form class="form" (ngSubmit)="connecter()">
    <h1>Connexion au portail</h1>
    @if (expire) { <div class="error" role="alert">Session expirée : reconnectez-vous.</div> }
    <label>E-mail ou identifiant<input name="id" [(ngModel)]="identifiant" required autocomplete="username"></label>
    <label>Mot de passe<input name="mdp" type="password" [(ngModel)]="motDePasse" required autocomplete="current-password"></label>
    @if (info) { <div class="ok" role="status">{{ info }}</div> }
    @if (msg) { <div class="error" role="alert">{{ msg }}</div> }
    <button [disabled]="envoi">{{ envoi ? 'Connexion…' : 'Accéder au portail' }}</button>
    <button type="button" class="ghost" (click)="changer('patient')">Créer un compte patient</button>
    <button type="button" class="ghost" (click)="changer('medecin')">Inscription médecin</button>
  </form>
  }

  @if (mode === 'patient') {
  <form class="form" #pf="ngForm" (ngSubmit)="inscrirePatient()">
    <h1>Compte patient</h1>
    <label>E-mail<input type="email" name="email" [(ngModel)]="p.email" required></label>
    <label>Mot de passe<input type="password" name="mdp" [(ngModel)]="p.motDePasse" required minlength="8"></label>
    <label>Nom<input name="nom" [(ngModel)]="p.nom" required maxlength="100"></label>
    <label>Prénom<input name="prenom" [(ngModel)]="p.prenom" required maxlength="100"></label>
    <label>Date de naissance<input type="date" name="dn" [(ngModel)]="p.date_naissance" required></label>
    <label>Téléphone<input type="tel" name="tel" [(ngModel)]="p.telephone" required placeholder="+216 00 000 000"></label>
    <label>Assurance (facultatif)<input name="as" [(ngModel)]="p.assurance" maxlength="150"></label>
    @if (msg) { <div class="error" role="alert">{{ msg }}</div> }
    <button [disabled]="pf.invalid || envoi">Créer mon compte</button>
    <button type="button" class="ghost" (click)="changer('connexion')">Retour à la connexion</button>
  </form>
  }

  @if (mode === 'medecin') {
  <form class="form" #mf="ngForm" (ngSubmit)="inscrireMedecin()">
    <h1>Inscription médecin</h1>
    <label>Nom<input name="nom" [(ngModel)]="m.nom" required></label>
    <label>Spécialité<input name="sp" [(ngModel)]="m.specialite" required></label>
    <label>E-mail<input type="email" name="email" [(ngModel)]="m.email" required></label>
    <label>Mot de passe<input type="password" name="mdp" [(ngModel)]="m.motDePasse" required></label>
    <label>Code d’inscription (fourni par l’hôpital)<input name="code" [(ngModel)]="m.code" required></label>
    @if (msg) { <div class="error" role="alert">{{ msg }}</div> }
    <button [disabled]="mf.invalid || envoi">Créer le compte</button>
    <button type="button" class="ghost" (click)="changer('connexion')">J’ai déjà un compte</button>
  </form>
  }
</div>` })
export class Connexion {
  api = inject(Api); router = inject(Router);
  mode: 'connexion' | 'patient' | 'medecin' = 'connexion';
  expire = inject(ActivatedRoute).snapshot.queryParamMap.has('expire');
  identifiant = ''; motDePasse = ''; msg = ''; info = ''; envoi = false;
  p = { email: '', motDePasse: '', nom: '', prenom: '', date_naissance: '', telephone: '', assurance: '' };
  m = { nom: '', specialite: '', email: '', motDePasse: '', code: '' };

  changer(mode: 'connexion' | 'patient' | 'medecin') { this.mode = mode; this.msg = ''; this.info = ''; }

  async connecter() {
    this.msg = ''; this.info = ''; this.expire = false; this.envoi = true;
    try {
      await this.api.connecter(this.identifiant.trim(), this.motDePasse);
      this.router.navigateByUrl('/');
    } catch (e) {
      this.msg = messageErreur(e).startsWith('Session') ? 'Identifiant ou mot de passe incorrect.' : messageErreur(e);
    }
    this.envoi = false;
  }

  async inscrirePatient() { await this.inscrire(() => this.api.inscrirePatient(this.p), this.p.email); }
  async inscrireMedecin() { await this.inscrire(() => this.api.inscrireMedecin(this.m), this.m.email); }

  private async inscrire(appel: () => Promise<unknown>, email: string) {
    this.msg = ''; this.envoi = true;
    try {
      await appel();
      this.changer('connexion');
      this.identifiant = email; this.motDePasse = '';
      this.info = 'Compte créé : vous pouvez vous connecter.';
    } catch (e) {
      this.msg = messageErreur(e);
    }
    this.envoi = false;
  }
}

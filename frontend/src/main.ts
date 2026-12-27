import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { CanActivateFn, Router, RouterOutlet, provideRouter } from '@angular/router';
import { Api, garde, jeton } from './app/api';
import { Connexion } from './app/connexion';
import { Consultations, Equipe, Factures, MENU, MaFiche, Patients, Planning, RendezVousPage, Shell } from './app/pages';

@Component({ selector: 'app-root', standalone: true, imports: [RouterOutlet], template: '<router-outlet />' })
class App {}

/** "/" mène à la première page du rôle connecté. */
const accueil: CanActivateFn = () => {
  const api = inject(Api), router = inject(Router);
  return router.parseUrl(api.role ? MENU[api.role][0].lien : '/connexion');
};

// Les chemins des pages ne commencent jamais comme ceux de la passerelle (/rendezvous, /factures...) :
// sinon nginx enverrait le rechargement de la page à la passerelle.
bootstrapApplication(App, { providers: [
  provideHttpClient(withInterceptors([jeton])),
  provideRouter([
    { path: 'connexion', component: Connexion },
    { path: '', component: Shell, canActivate: [garde], children: [
      { path: '', pathMatch: 'full', canActivate: [accueil], children: [] },
      { path: 'rendez-vous', component: RendezVousPage, canActivate: [garde], data: { roles: ['PATIENT', 'RECEPTIONNISTE', 'MEDECIN'] } },
      { path: 'ma-fiche', component: MaFiche, canActivate: [garde], data: { roles: ['PATIENT'] } },
      { path: 'patients', component: Patients, canActivate: [garde], data: { roles: ['RECEPTIONNISTE'] } },
      { path: 'planning', component: Planning, canActivate: [garde], data: { roles: ['MEDECIN'] } },
      { path: 'suivi-consultations', component: Consultations, canActivate: [garde], data: { roles: ['MEDECIN'] } },
      { path: 'facturation', component: Factures, canActivate: [garde], data: { roles: ['PATIENT', 'COMPTABLE', 'ADMIN'] } },
      { path: 'equipe', component: Equipe, canActivate: [garde], data: { roles: ['ADMIN'] } },
    ] },
    { path: '**', redirectTo: '' },
  ]),
] });

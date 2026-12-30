import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { RouterOutlet, provideRouter } from '@angular/router';
import { MesRendezVous } from './app/rendezvous';
import { auth, guard } from './app/api';
import { Factures } from './app/factures';
import { Planning } from './app/planning';
import { ConsultationPage } from './app/consultation';
import { Home, Login, Medecins, Patients, Shell } from './app/pages';

@Component({ selector: 'app-root', standalone: true, imports: [RouterOutlet], template: '<router-outlet />' })
class App {}

bootstrapApplication(App, { providers: [
  provideHttpClient(withInterceptors([auth])),
  provideRouter([
    { path: 'login', component: Login },
    { path: '', component: Shell, canActivate: [guard], children: [
      { path: '', component: Home, canActivate: [guard] },
      { path: 'patients', component: Patients, canActivate: [guard], data: { roles: ['MEDECIN', 'ADMIN', 'RECEPTIONNISTE'] } },
      { path: 'medecins', component: Medecins },
      { path: 'mes-rendez-vous', component: MesRendezVous, canActivate: [guard], data: { roles: ['PATIENT'] } },
      { path: 'planning', component: Planning, canActivate: [guard], data: { roles: ['MEDECIN'] } },
      { path: 'consultation/:rendezVousId', component: ConsultationPage, canActivate: [guard], data: { roles: ['MEDECIN'] } },
      { path: 'factures', component: Factures, canActivate: [guard], data: { roles: ['COMPTABLE', 'ADMIN', 'PATIENT'] } },
    ] },
    { path: '**', redirectTo: '' },
  ]),
] });

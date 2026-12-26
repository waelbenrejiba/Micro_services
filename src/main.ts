import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Component } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { RouterOutlet, provideRouter } from '@angular/router';
import { auth, guard } from './app/api';
import { demo } from './app/demo';
import { Home, Login, Medecins, Patients, Shell } from './app/pages';

@Component({ selector: 'app-root', standalone: true, imports: [RouterOutlet], template: '<router-outlet />' })
class App {}

bootstrapApplication(App, { providers: [
  provideHttpClient(withInterceptors([auth, demo])),
  provideRouter([
    { path: 'login', component: Login },
    { path: '', component: Shell, canActivate: [guard], children: [
      { path: '', component: Home, canActivate: [guard] },
      { path: 'patients', component: Patients, canActivate: [guard], data: { roles: ['MEDECIN', 'ADMIN'] } },
      { path: 'medecins', component: Medecins },
    ] },
    { path: '**', redirectTo: '' },
  ]),
] });

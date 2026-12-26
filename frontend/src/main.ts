import { Component, inject } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { DatePipe, registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import { HttpClient, HttpInterceptorFn, provideHttpClient, withInterceptors } from '@angular/common/http';

const jwt: HttpInterceptorFn = (req, next) => {
  const t = sessionStorage.getItem('token');
  return next(t && !req.url.includes('/auth/') ? req.clone({ setHeaders: { Authorization: `Bearer ${t}` } }) : req);
};

@Component({
  selector: 'app-root', standalone: true, imports: [FormsModule, DatePipe],
  template: `
  <p class="message" role="status">{{ message }}</p>
  @if (!session) {
    <div class="acces">
      <div class="intro">
        <h1>Espace médecin</h1>
        <p>Déclarez vos créneaux pour que les rendez-vous s'organisent sans conflit.</p>
        <svg viewBox="0 0 400 80" fill="none" stroke="#6fcdb8" stroke-width="3" aria-hidden="true"><path d="M0 40H120L140 15L165 70L190 5L210 40H400"/></svg>
      </div>
      <form (ngSubmit)="valider()">
        <h2>{{ inscription ? 'Créer un compte médecin' : 'Se connecter' }}</h2>
        @if (inscription) {
          <input name="nom" [(ngModel)]="f.nom" placeholder="Nom complet" required>
          <input name="specialite" [(ngModel)]="f.specialite" placeholder="Spécialité" required>
          <input name="code" [(ngModel)]="f.code" placeholder="Code médecin" required>
        }
        <input name="email" type="email" [(ngModel)]="f.email" placeholder="Email" required>
        <input name="mdp" type="password" [(ngModel)]="f.motDePasse" placeholder="Mot de passe (8 caractères minimum)" required>
        <button>{{ inscription ? 'Créer le compte' : 'Se connecter' }}</button>
        <button class="lien" type="button" (click)="inscription = !inscription; message = ''">{{ inscription ? "J'ai déjà un compte" : 'Créer un compte médecin' }}</button>
      </form>
    </div>
  } @else {
    <header><strong>Espace médecin</strong><button class="clair" (click)="quitter()">Se déconnecter</button></header>
    <main>
      <section>
        <h2>Mes disponibilités</h2>
        <div class="saisie">
          <input type="date" [(ngModel)]="jour" aria-label="Date">
          <input type="time" [(ngModel)]="debut" aria-label="Heure de début">
          <input type="time" [(ngModel)]="fin" aria-label="Heure de fin">
          <button (click)="ajouter()">Ajouter le créneau</button>
        </div>
        @for (d of dispos; track d.jour + d.creneau) {
          <div class="creneau"><div><strong>{{ d.jour | date:'EEEE d MMMM':'':'fr' }}</strong><small>{{ d.creneau }}</small></div><button (click)="retirer(d)">Retirer</button></div>
        } @empty { <p>Ajoutez votre premier créneau avec la date et les heures.</p> }
      </section>
      <section>
        <h2>Médecins</h2>
        <div class="saisie"><input [(ngModel)]="specialite" (ngModelChange)="charger()" placeholder="Spécialité exacte, ex. Cardiologie"></div>
        @for (m of medecins; track m.id) {
          <div class="medecin"><span class="avatar">{{ m.nom.charAt(0).toUpperCase() }}</span>
            <div><strong>{{ m.nom }}</strong><small>{{ m.specialite }}</small></div>
            <button class="clair" (click)="voir(m)">Voir les créneaux</button></div>
          @if (choisi === m.id) {
            @for (d of creneaux; track $index) { <div class="creneau">{{ d.jour | date:'EEEE d MMMM':'':'fr' }}, {{ d.creneau }}</div> }
            @empty { <p>Aucun créneau déclaré.</p> }
          }
        } @empty { <p>Aucun médecin trouvé.</p> }
      </section>
    </main>
  }`
})
class App {
  http = inject(HttpClient);
  session: any = JSON.parse(sessionStorage.getItem('session') || 'null');
  inscription = false; f: any = {}; message = '';
  medecins: any[] = []; dispos: any[] = []; creneaux: any[] = [];
  choisi = 0; specialite = ''; jour = ''; debut = ''; fin = '';

  constructor() { if (this.session) this.demarrer(); }

  erreur = (e: any) => {
    if (e.status === 401 && this.session) this.quitter();
    this.message = e.error?.message || 'La demande a échoué. Vérifiez les champs et réessayez.';
  };
  valider() {
    this.message = '';
    if (this.inscription) {
      this.http.post(`/api/auth/register/medecin`, this.f).subscribe({
        next: () => { this.inscription = false; this.message = 'Compte créé. Connectez-vous.'; }, error: this.erreur });
    } else {
      this.http.post<any>('/api/auth/login', this.f).subscribe({ next: s => {
        this.session = s; this.f = {};
        sessionStorage.setItem('token', s.token); sessionStorage.setItem('session', JSON.stringify(s));
        this.demarrer();
      }, error: this.erreur });
    }
  }
  mesUrl() { return `/api/medecins/${this.session.medecinId}/disponibilites`; }
  demarrer() {
    this.charger();
    if (this.session.medecinId) this.http.get<any[]>(this.mesUrl()).subscribe({ next: d => this.dispos = d, error: this.erreur });
  }
  charger() {
    this.http.get<any[]>('/api/medecins', { params: { specialite: this.specialite } })
      .subscribe({ next: m => this.medecins = m, error: this.erreur });
  }
  voir(m: any) {
    this.http.get<any[]>(`/api/medecins/${m.id}/disponibilites`)
      .subscribe({ next: d => { this.choisi = m.id; this.creneaux = d; }, error: this.erreur });
  }
  enregistrer(liste: any[]) {
    this.http.put<any[]>(this.mesUrl(), liste).subscribe({ next: d => { this.dispos = d; this.choisi = 0; this.message = 'Disponibilités enregistrées.'; }, error: this.erreur });
  }
  ajouter() {
    const creneau = `${this.debut}-${this.fin}`;
    if (!this.jour || !this.debut || !this.fin || this.fin <= this.debut) { this.message = "Choisissez une date et une heure de fin après le début."; return; }
    if (this.dispos.some(d => d.jour === this.jour && d.creneau === creneau)) { this.message = 'Ce créneau existe déjà.'; return; }
    this.enregistrer([...this.dispos, { jour: this.jour, creneau }].sort((a, b) => (a.jour + a.creneau).localeCompare(b.jour + b.creneau)));
  }
  retirer(x: any) { this.enregistrer(this.dispos.filter(d => d !== x)); }
  quitter() { sessionStorage.clear(); this.session = null; this.dispos = []; this.message = ''; }
}
registerLocaleData(localeFr);
bootstrapApplication(App, { providers: [provideHttpClient(withInterceptors([jwt]))] });

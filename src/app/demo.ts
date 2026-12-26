import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { of } from 'rxjs';

// DEMO : données fictives. DJANGO_REEL : patients et token vont au port 8000.
export const DEMO = true;
export const DJANGO_REEL = true;

let patients = [
  { id: 1, nom: 'Ben Ali', prenom: 'Sami', date_naissance: '1984-03-12', telephone: '00 000 001' },
  { id: 2, nom: 'Trabelsi', prenom: 'Ines', date_naissance: '1992-07-25', telephone: '00 000 002' },
];
const medecins = [
  { id: 1, nom: 'Moreau', prenom: 'Élodie', specialite: 'Cardiologie', email: 'demo1@example.com' },
  { id: 2, nom: 'Gharbi', prenom: 'Karim', specialite: 'Pédiatrie', email: 'demo2@example.com' },
];
const dispos: Record<number, unknown> = { 1: [{ jour: 'LUNDI', heureDebut: '09:00', heureFin: '12:00' }] };

export const demo: HttpInterceptorFn = (req, next) => {
  if (!DEMO || (DJANGO_REEL && /^\/api\/(patients|auth\/token)/.test(req.url))) return next(req);
  const url = req.url, body = req.body as any;
  const id = Number(url.match(/\/(\d+)/)?.[1]);
  const ok = (data: unknown) => of(new HttpResponse({ status: 200, body: structuredClone(data) }));

  if (url === '/api/auth/login') return ok({ token: 'demo', id: 1 });
  if (url.startsWith('/api/auth/token')) return ok({ access: 'demo', refresh: 'demo' });
  if (url.startsWith('/api/auth/register')) return ok({});
  if (url === '/api/patients/count') return ok({ count: patients.length });
  if (url.startsWith('/api/patients')) {
    if (req.method === 'POST') patients.push({ ...body, id: Date.now() });
    if (req.method === 'PATCH') patients = patients.map(p => p.id === id ? { ...p, ...body } : p);
    if (req.method === 'DELETE') patients = patients.filter(p => p.id !== id);
    if (req.method !== 'GET') return ok({});
    if (id) return ok(patients.find(p => p.id === id));
    const q = (req.params.get('search') ?? '').toLowerCase();
    const sens = req.params.get('ordering') === '-nom' ? -1 : 1;
    return ok({ results: patients.filter(p => `${p.nom} ${p.prenom}`.toLowerCase().includes(q))
      .sort((a, b) => sens * a.nom.localeCompare(b.nom)), next: null });
  }
  if (url.endsWith('/disponibilites')) {
    if (req.method === 'PUT') dispos[id] = structuredClone(body);
    return ok(dispos[id] ?? []);
  }
  if (id) return ok(medecins.find(m => m.id === id));
  const sp = (req.params.get('specialite') ?? '').toLowerCase();
  return ok(medecins.filter(m => m.specialite.toLowerCase().includes(sp)));
};

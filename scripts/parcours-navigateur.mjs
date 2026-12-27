// Parcours de chaque rôle dans un vrai navigateur (Playwright), contre la pile Docker (http://localhost:4200).
// Crée un médecin, un patient et une fiche ; prend une capture par page.
// Playwright n'est pas une dépendance du projet : l'installer dans un dossier à part, puis y copier ce fichier.
//   mkdir ../outils-navigateur && cd ../outils-navigateur
//   npm init -y && npm i playwright@1 && npx playwright install chromium
//   cp ../hopital/scripts/parcours-navigateur.mjs . && node parcours-navigateur.mjs ../hopital/docs/captures
import { chromium } from 'playwright';

const FRONT = process.env.FRONT ?? 'http://localhost:4200';
const CAPTURES = process.argv[2];
const S = Date.now().toString().slice(-7);
const d1 = new Date(Date.now() + 86400000);
const demain = new Date(d1.getTime() - d1.getTimezoneOffset() * 60000).toISOString().slice(0, 10); // demain, heure locale
const erreursConsole = [], erreursPage = [], reponsesEnErreur = [];

const navigateur = await chromium.launch();
const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 860 }, locale: 'fr-FR' });
const page = await contexte.newPage();
page.on('console', m => { if (m.type() === 'error') erreursConsole.push(m.text()); });
page.on('pageerror', e => erreursPage.push(String(e)));
page.on('response', r => { if (r.status() >= 400) reponsesEnErreur.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
page.on('dialog', d => d.accept());

const etape = t => console.log('  ok   ' + t);
const capture = async nom => { await page.waitForTimeout(300); await page.screenshot({ path: `${CAPTURES}/${nom}.png`, fullPage: true }); etape(`capture ${nom}.png`); };
const texte = async (t, timeout = 15000) => page.getByText(t).first().waitFor({ timeout });

async function connecter(id, mdp, pageAttendue) {
  await page.goto(FRONT + '/connexion');
  await page.getByLabel('E-mail ou identifiant').fill(id);
  await page.getByLabel('Mot de passe').fill(mdp);
  await page.getByRole('button', { name: 'Accéder au portail' }).click();
  await page.waitForURL('**' + pageAttendue);
  etape(`connexion ${id} -> ${pageAttendue}`);
}
const deconnecter = async () => { await page.getByRole('button', { name: 'Déconnexion' }).click(); await page.waitForURL('**/connexion'); };
const menu = async titre => { await page.getByRole('link', { name: titre, exact: true }).click(); };

try {
  console.log('Connexion et inscriptions');
  await page.goto(FRONT + '/');
  await page.waitForURL('**/connexion');
  await capture('01-connexion');

  // Médecin : inscription par le formulaire
  const medNom = `Parcours${S}`, medEmail = `medecin.pw${S}@hopital.tn`;
  await page.getByRole('button', { name: 'Inscription médecin' }).click();
  await page.getByLabel('Nom', { exact: true }).fill(medNom);
  await page.getByLabel('Spécialité').fill('Generaliste');
  await page.getByLabel('E-mail').fill(medEmail);
  await page.getByLabel('Mot de passe').fill('medecin-demo-2026');
  await page.getByLabel('Code d’inscription (fourni par l’hôpital)').fill('MED-2026');
  await capture('02-inscription-medecin');
  await page.getByRole('button', { name: 'Créer le compte' }).click();
  await texte('Compte créé : vous pouvez vous connecter.');
  etape('inscription médecin');

  // Patient : inscription par le formulaire
  const patEmail = `patient.pw${S}@exemple.tn`;
  await page.getByRole('button', { name: 'Créer un compte patient' }).click();
  await page.getByLabel('E-mail').fill(patEmail);
  await page.getByLabel('Mot de passe').fill('patient-demo-2026');
  await page.getByLabel('Nom', { exact: true }).fill('Navigateur');
  await page.getByLabel('Prénom').fill(`Patient ${S}`);
  await page.getByLabel('Date de naissance').fill('1993-04-05');
  await page.getByLabel('Téléphone').fill('+216 20 333 444');
  await page.getByLabel('Assurance (facultatif)').fill('CNAM');
  await capture('03-inscription-patient');
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await texte('Compte créé : vous pouvez vous connecter.');
  etape('inscription patient');

  console.log('MEDECIN : planning');
  await connecter(medEmail, 'medecin-demo-2026', '/planning');
  await page.getByRole('button', { name: 'Ajouter un créneau' }).click();
  await page.getByLabel('Jour', { exact: true }).last().fill(demain);
  await page.getByLabel('Créneau', { exact: true }).last().fill('09:00-12:00');
  await page.getByRole('button', { name: 'Enregistrer le planning' }).click();
  await texte('Planning enregistré.');
  await capture('10-medecin-planning');
  await deconnecter();

  console.log('PATIENT : rendez-vous, report, annulation, fiche');
  await connecter(patEmail, 'patient-demo-2026', '/rendez-vous');
  const choisirMedecin = () => page.getByLabel('Médecin').selectOption({ label: `Dr ${medNom} — Generaliste` });
  await choisirMedecin();
  await page.getByLabel('Date', { exact: true }).fill(demain);
  await page.getByLabel('Créneau').selectOption('10:00');
  await page.getByRole('button', { name: 'Réserver' }).click();
  await texte('Rendez-vous enregistré.');
  etape('rendez-vous pris à 10:00');
  await page.getByRole('row').filter({ hasText: `${demain} 10:00` }).getByRole('button', { name: 'Reporter' }).click();
  await page.getByLabel('Créneau').selectOption('10:30');
  await page.locator('form').getByRole('button', { name: 'Reporter' }).click();
  await texte('Rendez-vous reporté.');
  etape('rendez-vous reporté à 10:30');
  await choisirMedecin();
  await page.getByLabel('Date', { exact: true }).fill(demain);
  await page.getByLabel('Créneau').selectOption('11:00');
  await page.getByRole('button', { name: 'Réserver' }).click();
  await texte('Rendez-vous enregistré.');
  await page.getByRole('row').filter({ hasText: `${demain} 11:00` }).getByRole('button', { name: 'Annuler' }).click();
  await texte('Rendez-vous annulé.');
  etape('rendez-vous de 11:00 annulé');
  await capture('20-patient-rendez-vous');
  await menu('Ma fiche');
  await texte('Identifiant');
  const patientId = (await page.getByRole('row').filter({ hasText: 'Identifiant' }).locator('td').innerText()).trim();
  etape(`fiche lue (patientId ${patientId})`);
  await capture('21-patient-fiche');
  await deconnecter();

  console.log('RECEPTIONNISTE : patients, compte pour une fiche, rendez-vous');
  await connecter('reception', 'reception-demo-2026', '/patients');
  await page.getByRole('button', { name: 'Nouvelle fiche' }).click();
  const drawer = page.locator('form.drawer');
  await drawer.getByLabel('Nom', { exact: true }).fill(`Fiche${S}`);
  await drawer.getByLabel('Prénom').fill('Reception');
  await drawer.getByLabel('Date de naissance').fill('1985-06-15');
  await drawer.getByLabel('Téléphone').fill('+216 20 555 666');
  await drawer.getByLabel('Assurance').fill('CNAM');
  await drawer.getByRole('button', { name: 'Enregistrer' }).click();
  await texte('Fiche créée.');
  await page.getByPlaceholder('Rechercher un patient').fill(`Fiche${S}`);
  await page.getByRole('button', { name: 'Rechercher' }).click();
  await page.getByRole('row').filter({ hasText: `Fiche${S}` }).getByRole('button', { name: 'Créer le compte' }).click();
  await drawer.getByLabel('E-mail').fill(`fiche.pw${S}@exemple.tn`);
  await drawer.getByLabel('Mot de passe').fill('patient-demo-2026');
  await drawer.getByRole('button', { name: 'Créer le compte' }).click();
  await texte('Compte créé.');
  etape('fiche créée puis compte rattaché par la réception');
  await capture('30-reception-patients');
  await menu('Rendez-vous');
  await page.getByLabel('Patient').selectOption({ label: `Fiche${S} Reception (1985-06-15)` });
  await choisirMedecin();
  await page.getByLabel('Date', { exact: true }).fill(demain);
  await page.getByLabel('Créneau').selectOption('09:00');
  await page.getByRole('button', { name: 'Réserver' }).click();
  await texte('Rendez-vous enregistré.');
  etape('rendez-vous pris par la réception');
  await capture('31-reception-rendez-vous');
  await deconnecter();

  console.log('MEDECIN : rendez-vous, consultation (créer, modifier, terminer), historique');
  await connecter(medEmail, 'medecin-demo-2026', '/planning');
  await menu('Mes rendez-vous');
  await texte(`${demain} 10:30`);
  await capture('11-medecin-rendez-vous');
  await page.getByRole('row').filter({ hasText: `${demain} 10:30` }).getByRole('link', { name: 'Consultation' }).click();
  await page.waitForURL('**/suivi-consultations?rdv=*');
  await page.getByLabel('Symptômes').fill('Fièvre');
  await page.getByLabel('Diagnostic').fill('Grippe');
  await page.getByRole('button', { name: 'Créer la consultation' }).click();
  await texte('Consultation créée.');
  await page.getByRole('button', { name: 'Modifier' }).click();
  await page.locator('table').getByLabel('Notes').fill('Repos trois jours');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await texte('Consultation modifiée.');
  await page.getByRole('button', { name: 'Terminer' }).click();
  await texte('Consultation terminée : la facture sera créée par la facturation.');
  await texte('Terminée');
  etape('consultation créée, modifiée, terminée ; historique affiché');
  await capture('12-medecin-consultations');
  await deconnecter();

  console.log('PATIENT : sa facture (lecture seule)');
  await connecter(patEmail, 'patient-demo-2026', '/rendez-vous');
  await menu('Mes factures');
  const nonPayee = page.getByRole('cell', { name: 'Non payée', exact: true });
  for (let i = 0; i < 30 && !(await nonPayee.count()); i++) {
    await page.waitForTimeout(2000);
    await page.getByLabel('Statut').selectOption('PAYEE'); await page.getByLabel('Statut').selectOption('');
  }
  await nonPayee.first().waitFor();
  if (await page.getByRole('button', { name: 'Payer' }).count()) throw new Error('bouton Payer visible pour un patient');
  etape('facture visible, sans bouton de paiement');
  await capture('22-patient-factures');
  await deconnecter();

  console.log('COMPTABLE : factures, filtre, paiement');
  await connecter('comptable@hopital.tn', 'comptable-demo-2026', '/facturation');
  await page.getByLabel('Statut').selectOption('NON_PAYEE');
  const ligne = page.getByRole('row').filter({ hasText: patientId });
  await ligne.first().waitFor();
  await ligne.getByLabel('Mode de paiement').selectOption('ESPECES');
  await ligne.getByRole('button', { name: 'Payer' }).click();
  await page.getByText(/Facture \d+ payée\./).waitFor();
  await page.getByLabel('Statut').selectOption('PAYEE');
  await page.getByRole('row').filter({ hasText: patientId }).getByText('ESPECES').waitFor();
  etape('facture du patient payée en espèces');
  await capture('40-comptable-factures');
  await deconnecter();

  console.log('ADMIN : médecins, disponibilités, factures');
  await connecter('admin@hopital.tn', 'admin-demo-2026', '/equipe');
  await page.getByPlaceholder('Nom').fill(`Admin${S}`);
  await page.getByPlaceholder('Spécialité').fill('Cardiologie');
  await page.getByRole('button', { name: 'Ajouter un médecin' }).click();
  await texte(`Dr Admin${S} ajouté.`);
  await page.getByRole('button', { name: 'Ajouter un créneau' }).click();
  await page.getByLabel('Jour', { exact: true }).last().fill('Lundi');
  await page.getByRole('button', { name: 'Enregistrer le planning' }).click();
  await texte('Planning enregistré.');
  etape('médecin ajouté et disponibilités enregistrées');
  await capture('50-admin-medecins');
  await menu('Factures');
  await page.getByRole('row').nth(1).waitFor();
  await capture('51-admin-factures');
  await deconnecter();

  console.log('Rechargement d\'une page interne');
  await connecter(patEmail, 'patient-demo-2026', '/rendez-vous');
  await page.goto(FRONT + '/ma-fiche');
  await texte('Identifiant');
  etape('rechargement direct de /ma-fiche : page affichée');
} catch (e) {
  console.log('ÉCHEC : ' + e.message.split('\n')[0]);
  await page.screenshot({ path: `${CAPTURES}/../echec-parcours.png`, fullPage: true }).catch(() => {});
  process.exitCode = 1;
}

console.log('\nRéponses HTTP en erreur vues par le navigateur :', reponsesEnErreur.length ? '' : 'aucune');
reponsesEnErreur.forEach(r => console.log('  ' + r));
console.log('Erreurs JavaScript (pageerror) :', erreursPage.length ? '' : 'aucune');
erreursPage.forEach(r => console.log('  ' + r));
console.log('Messages d\'erreur de la console :', erreursConsole.length ? '' : 'aucun');
erreursConsole.forEach(r => console.log('  ' + r));
await navigateur.close();

// Rapport de consultation en PDF, créé dans le navigateur (même présentation que facture-pdf.ts).
// Réservé au médecin : les données viennent de GET /consultations, accessible au seul rôle MEDECIN.

export interface LigneOrdonnance { medicament: string; posologie: string; duree?: string; }
export interface DonneesRapport {
  rendezVousId: number;
  dateRendezVous: string;
  motif?: string | null;
  consultation: {
    symptomes: string; diagnostic: string; notes?: string; ordonnance?: LigneOrdonnance[];
    dateFin?: string; updatedAt?: string;
  };
  patient: { nom: string; prenom: string; date_naissance?: string } | null;
  medecin: { nom: string; specialite?: string } | null;
}

/** Erreur à montrer telle quelle au médecin. */
export class RapportImpossible extends Error {}

const TEAL = '#00766b', ENCRE = '#0f1a30', GRIS = '#5b6b7f', LIGNE = '#e2e8ee';
const MARGE = 20, LARGEUR = 170, BAS = 268;           // en mm, page A4 de 210 x 297
const POLICE_ARABE = '/polices/Amiri-Regular.ttf';     // police libre (OFL), servie par le front

const ARABE = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/;
// Ce que les polices de base du PDF savent écrire (Latin-1 et quelques signes français)
const LATIN = /^[\u0000-\u00ff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013\u2014\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]$/;

// Les polices de base d'un PDF n'ont pas l'espace fine que le format français met dans les nombres
const net = (texte: string) => texte.replace(/[\u202f\u00a0]/g, ' ').replace(/\t/g, '    ');
const dateLongue = (d: string) => net(new Date(d).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }));
const naissance = (d: string) => net(new Date(`${d}T00:00:00`).toLocaleDateString('fr-FR', { dateStyle: 'long' }));

/** Refuse un caractère que le PDF afficherait mal, plutôt que de produire un document illisible. */
function verifier(textes: string[]) {
  for (const texte of textes) {
    for (const c of texte) {
      if (!LATIN.test(c) && !ARABE.test(c) && !/\s/.test(c)) {
        throw new RapportImpossible(`Le rapport contient un caractère que le PDF ne sait pas écrire (« ${c} »). Retirez-le de la consultation, puis réessayez.`);
      }
    }
  }
}

async function policeArabe(): Promise<string> {
  const reponse = await fetch(POLICE_ARABE);
  if (!reponse.ok) throw new Error(String(reponse.status));
  return base64(await reponse.arrayBuffer());
}

function base64(donnees: ArrayBuffer) {
  const octets = new Uint8Array(donnees);
  let binaire = '';
  for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(binaire);
}

/** Crée le document. `chargerPolice` sert seulement si un texte contient de l'arabe. */
export async function creerRapport(d: DonneesRapport, chargerPolice: () => Promise<string> = policeArabe) {
  const c = d.consultation;
  const ordonnance = (c.ordonnance ?? []).filter(l => l.medicament?.trim() || l.posologie?.trim());
  const textes = [c.symptomes, c.diagnostic, c.notes ?? '', d.motif ?? '', d.patient?.nom ?? '', d.patient?.prenom ?? '',
    d.medecin?.nom ?? '', d.medecin?.specialite ?? '', ...ordonnance.flatMap(l => [l.medicament, l.posologie, l.duree ?? ''])];
  verifier(textes);

  const { jsPDF } = await import('jspdf'); // chargé seulement au premier clic
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });

  if (textes.some(t => ARABE.test(t))) {
    try {
      pdf.addFileToVFS('Amiri-Regular.ttf', await chargerPolice());
      pdf.addFont('Amiri-Regular.ttf', 'Amiri', 'normal');
    } catch {
      throw new RapportImpossible('Le rapport contient du texte en arabe, mais la police qui permet de l’écrire n’a pas pu être chargée. Rechargez la page et réessayez.');
    }
  }

  let y = 0;
  const ecrire = (texte: string, x: number, yy: number, taille = 10, couleur = ENCRE, gras = false, aDroite = false) => {
    pdf.setFont('helvetica', gras ? 'bold' : 'normal').setFontSize(taille).setTextColor(couleur);
    pdf.text(net(texte), x, yy, { align: aDroite ? 'right' : 'left' });
  };
  /** Passe à la page suivante si `hauteur` mm ne tiennent plus. Renvoie vrai si une page a été ajoutée. */
  const place = (hauteur: number) => {
    if (y + hauteur <= BAS) return false;
    pdf.addPage();
    y = MARGE;
    return true;
  };
  /** Découpe un texte à la largeur voulue, avec la police qui sait l'écrire. */
  const decouper = (texte: string, largeur: number, taille = 10) => {
    const arabe = ARABE.test(texte);
    // sens du paragraphe : celui de sa première lettre (un mot arabe dans une phrase française reste à gauche)
    const droiteAGauche = ARABE.test(texte.match(/[A-Za-z\u00c0-\u024f\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/)?.[0] ?? '');
    pdf.setFont(arabe ? 'Amiri' : 'helvetica', 'normal').setFontSize(taille);
    return { arabe, droiteAGauche, lignes: pdf.splitTextToSize(net(texte), largeur) as string[], pas: arabe ? 6 : 5 };
  };
  const ecrireLignes = (bloc: ReturnType<typeof decouper>, x: number, largeur: number, yy: number, taille = 10) => {
    pdf.setFont(bloc.arabe ? 'Amiri' : 'helvetica', 'normal').setFontSize(taille).setTextColor(ENCRE);
    // droite à gauche : la ponctuation de fin de phrase reste à gauche, à la fin de la ligne
    const sens = bloc.droiteAGauche
      ? { align: 'right' as const, isInputVisual: false, isOutputVisual: true, isInputRtl: true, isOutputRtl: false }
      : { align: 'left' as const };
    bloc.lignes.forEach((ligne, i) => pdf.text(ligne, bloc.droiteAGauche ? x + largeur : x, yy + i * bloc.pas, sens));
  };
  /** Paragraphe long : coupé ligne par ligne sur plusieurs pages si besoin. */
  const paragraphe = (texte: string) => {
    const bloc = decouper(texte, LARGEUR);
    for (const ligne of bloc.lignes) {
      place(bloc.pas);
      ecrireLignes({ ...bloc, lignes: [ligne] }, MARGE, LARGEUR, y);
      y += bloc.pas;
    }
  };
  const rubrique = (titre: string, texte?: string | null) => {
    if (!texte?.trim()) return; // une rubrique vide n'apparaît pas
    place(16); // le titre ne reste jamais seul en bas de page
    ecrire(titre, MARGE, y, 12, TEAL, true);
    y += 7;
    paragraphe(texte.trim());
    y += 5;
  };

  // En-tête
  pdf.setFillColor(TEAL).rect(0, 0, 210, 32, 'F');
  ecrire('Hôpital Microservices (démo)', MARGE, 15, 15, '#ffffff', true);
  ecrire('Service de consultation', MARGE, 23, 10, '#ffffff');
  ecrire('Rapport de consultation', 190, 19, 14, '#ffffff', true, true);

  // Informations
  const medecin = d.medecin ? `Dr. ${d.medecin.nom}${d.medecin.specialite ? ', ' + d.medecin.specialite : ''}` : 'Médecin inconnu';
  const patient = d.patient ? `${d.patient.nom} ${d.patient.prenom}` : 'Patient inconnu';
  const infos: [string, string][] = [
    ['Médecin', medecin],
    ['Patient', patient],
    ...(d.patient?.date_naissance ? [['Né(e) le', naissance(d.patient.date_naissance)] as [string, string]] : []),
    ['Consultation du', dateLongue(c.dateFin ?? c.updatedAt ?? d.dateRendezVous)],
    ['Rendez-vous', `n° ${d.rendezVousId}, prévu le ${dateLongue(d.dateRendezVous)}`],
    ...(d.motif?.trim() ? [['Motif', d.motif.trim()] as [string, string]] : []),
  ];
  y = 46;
  for (const [nom, valeur] of infos) {
    const bloc = decouper(valeur, 125);
    place(bloc.lignes.length * bloc.pas);
    ecrire(nom, MARGE, y, 10, GRIS);
    ecrireLignes(bloc, 62, 125, y);
    y += bloc.lignes.length * bloc.pas + 2;
  }
  pdf.setDrawColor(LIGNE).line(MARGE, y, MARGE + LARGEUR, y);
  y += 10;

  rubrique('Symptômes', c.symptomes);
  rubrique('Diagnostic', c.diagnostic);
  rubrique('Notes', c.notes);

  // Ordonnance en tableau ; l'en-tête est répété sur chaque nouvelle page
  if (ordonnance.length) {
    const colonnes = [{ titre: 'Médicament', x: 24, l: 66 }, { titre: 'Posologie', x: 94, l: 62 }, { titre: 'Durée', x: 160, l: 28 }];
    const entete = () => {
      pdf.setFillColor('#f6f8fa').rect(MARGE, y - 6, LARGEUR, 10, 'F');
      colonnes.forEach(col => ecrire(col.titre, col.x, y, 10, GRIS, true));
      y += 10;
    };
    place(30);
    ecrire('Ordonnance', MARGE, y, 12, TEAL, true);
    y += 10;
    entete();
    for (const ligne of ordonnance) {
      const cellules = [ligne.medicament, ligne.posologie, ligne.duree || '–'].map((t, i) => decouper(t.trim(), colonnes[i].l));
      const hauteur = Math.max(...cellules.map(b => b.lignes.length * b.pas)) + 3;
      if (place(hauteur + 4)) { y += 6; entete(); }
      cellules.forEach((bloc, i) => ecrireLignes(bloc, colonnes[i].x, colonnes[i].l, y));
      y += hauteur;
      pdf.setDrawColor(LIGNE).line(MARGE, y - 4, MARGE + LARGEUR, y - 4);
    }
    y += 6;
  }

  // Signature
  place(36);
  y += 4;
  ecrire('Signature et cachet du médecin', 120, y, 10, GRIS);
  pdf.setDrawColor(LIGNE).rect(120, y + 3, 70, 24);

  // Pied de page : mention et numéro sur chaque page
  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    ecrire('Document de démonstration, projet universitaire.', MARGE, 285, 8, GRIS);
    ecrire(`Page ${i} / ${pages}`, 190, 285, 8, GRIS, false, true);
  }
  pdf.setProperties({ title: `Rapport de consultation, rendez-vous ${d.rendezVousId}` });
  return pdf;
}

/** Crée le rapport puis le télécharge. Le nom du fichier ne contient pas le nom du patient. */
export async function telechargerRapport(d: DonneesRapport) {
  const pdf = await creerRapport(d);
  pdf.save(`rapport-consultation-${d.rendezVousId}.pdf`);
}

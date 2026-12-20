'use strict';

const amount = (value, label) => {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(label + ' doit être un entier positif ou nul.');
  }
  return value;
};

const sum = (values) => values.reduce((total, value) => amount(total + value, 'Total'), 0);

// Répartit les francs entiers sans en créer ni en perdre. Les égalités
// suivent l’ordre stable des participants pour reproduire le même bilan.
function repartir(montant, quantites, totalSujets) {
  const total = BigInt(totalSujets);
  const parts = quantites.map((quantite, index) => {
    const produit = BigInt(montant) * BigInt(quantite);
    return { index, part: Number(produit / total), reste: produit % total };
  });
  const francs = montant - sum(parts.map(({ part }) => part));
  const ordre = [...parts].sort((a, b) =>
    a.reste === b.reste ? a.index - b.index : a.reste > b.reste ? -1 : 1
  );
  for (let i = 0; i < francs; i++) ordre[i].part++;
  return parts.map(({ part }) => part);
}

function bilanBande({ sujetsRecus, vendus = 0, consommes = 0, morts = 0,
  ventes = [], charges = [], participants = [], archivee = false }) {
  for (const [label, valeur] of Object.entries({ sujetsRecus, vendus, consommes, morts })) {
    amount(valeur, label);
  }
  if (!sujetsRecus) throw new RangeError('Le nombre de sujets reçus doit être supérieur à zéro.');
  const stock = sujetsRecus - sum([vendus, consommes, morts]);
  if (stock < 0) throw new RangeError('Les sorties dépassent le nombre de sujets reçus.');
  const recettes = sum(ventes.map((v) => amount(v, 'Recette')));
  const chargesConfirmees = sum(charges.filter((v) => v !== null).map((v) => amount(v, 'Charge')));
  const chargesSansPrix = charges.filter((v) => v === null).length;
  const resultat = recettes - chargesConfirmees;
  const quantites = participants.map(({ sujets }) => {
    if (!amount(sujets, 'Sujets attribués')) throw new RangeError('Attribuez au moins un sujet par participant.');
    return sujets;
  });
  const ecartAttribution = participants.length ? sujetsRecus - sum(quantites) : null;
  const repartition = ecartAttribution === 0 ? (() => {
    const recettesParPersonne = repartir(recettes, quantites, sujetsRecus);
    const chargesParPersonne = repartir(chargesConfirmees, quantites, sujetsRecus);
    return participants.map(({ id, capitalInitial = 0, retraits = [] }, i) => {
      const retrait = sum(retraits.map((v) => amount(v, 'Retrait')));
      const capital = amount(capitalInitial, 'Capital initial');
      const partResultat = recettesParPersonne[i] - chargesParPersonne[i];
      const soldeRestant = capital + partResultat - retrait;
      if (!Number.isSafeInteger(soldeRestant)) throw new RangeError('Solde hors limite.');
      return { id, sujets: quantites[i], pourcentage: quantites[i] / sujetsRecus * 100,
        recettes: recettesParPersonne[i], charges: chargesParPersonne[i], resultat: partResultat,
        capitalInitial: capital, retrait, soldeRestant };
    });
  })() : [];
  return { sujetsRecus, vendus, consommes, morts, stock, recettes, chargesConfirmees, chargesSansPrix,
    resultat, provisoire: !archivee || chargesSansPrix > 0, ecartAttribution, participants: repartition };
}

module.exports = { bilanBande };

const lignes = document.querySelector('#lignes');
const modele = document.querySelector('#ligne');
const ajouter = document.querySelector('#ajouter');

if (lignes && modele && ajouter) {
  ajouter.hidden = false;
  const configurer = () => {
    const articles = [...lignes.children];
    ajouter.disabled = articles.length >= 20;
    for (const article of articles) article.querySelector('.retirer').hidden = articles.length === 1;
  };
  ajouter.addEventListener('click', () => {
    lignes.append(modele.content.cloneNode(true));
    configurer();
    lignes.lastElementChild.querySelector('select').focus();
  });
  lignes.addEventListener('click', (evenement) => {
    const bouton = evenement.target.closest('.retirer');
    if (!bouton || lignes.children.length === 1) return;
    bouton.closest('.ligne-article').remove();
    configurer();
    ajouter.focus();
  });
  configurer();
}

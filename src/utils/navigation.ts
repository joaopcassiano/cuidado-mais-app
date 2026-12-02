// Leva o app para uma tela da pilha principal (Login, SignUp...), de qualquer
// lugar dentro das abas: sobe até o navegador raiz e reinicia o histórico nele.
export function resetToRoot(navigation: any, routeName: "Login" | "SignUp") {
  let nav = navigation;
  while (nav?.getParent?.()) nav = nav.getParent();
  nav.reset({ index: 0, routes: [{ name: routeName }] });
}

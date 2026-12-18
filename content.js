// Quan obres el dashboard, envia els pendents a l'extensió (per si la petició en segon pla falla).
(function () {
  const data = self.EducliaParser.parseDashboard(document.documentElement.outerHTML);
  if (data) chrome.runtime.sendMessage({ type: 'pageData' });
})();

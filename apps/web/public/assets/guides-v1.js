// Guide pages: show the Copy buttons on code and template cards. The text works without it.
for (const button of document.querySelectorAll(".gd-body .g-copy")) {
  if (!navigator.clipboard) break;
  button.hidden = false;
  button.addEventListener("click", () => {
    navigator.clipboard.writeText(button.dataset.copy || "").then(() => {
      button.textContent = "Copied";
      setTimeout(() => (button.textContent = "Copy"), 1400);
    });
  });
}

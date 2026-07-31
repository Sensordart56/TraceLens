document.querySelectorAll("[data-demo-action]").forEach((button) => {
  button.addEventListener("click", () => {
    const toast = document.querySelector(".toast");
    if (!toast) return;
    toast.textContent = button.getAttribute("data-demo-action") || "Demo action completed";
    toast.classList.add("show");
    window.setTimeout(() => toast.classList.remove("show"), 1600);
  });
});

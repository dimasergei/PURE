const $ = (id) => document.getElementById(id);
async function show() {
  const { enabled, last } = await chrome.storage.local.get(["enabled", "last"]);
  $("status").textContent =
    (enabled ? "Running" : "Stopped") + " · " + (last || "Not connected");
}
chrome.storage.onChanged.addListener(show);
show();
for (const op of ["pair", "grant", "start", "stop"])
  $(op).onclick = async () => {
    try {
      if (op === "grant") {
        const u = new URL($("site").value);
        if (
          u.protocol !== "https:" ||
          u.username ||
          u.password ||
          u.port ||
          u.hostname.includes("*") ||
          u.hostname === "getpurelabs.com"
        )
          throw Error("Choose a separate HTTPS site.");
        const origin = u.origin + "/*";
        if (!(await chrome.permissions.contains({origins:[origin]})) && !(await chrome.permissions.request({ origins: [origin] })))
          throw Error("Permission not granted");
      } else {
        const r = await chrome.runtime.sendMessage({
          op,
          code: $("code").value.trim(),
        });
        if (r?.error) throw Error(r.error);
        $("code").value = "";
      }
      await show();
    } catch (e) {
      $("status").textContent = e.message;
    }
  };

$("file").onchange = async () => {
  try {
    const f = $("file").files[0],
      u = new URL($("site").value);
    if (
      !f ||
      f.size > 1048576 ||
      u.protocol !== "https:" ||
      !(await chrome.permissions.contains({ origins: [u.origin + "/*"] }))
    )
      throw Error("Grant the destination site and choose a file up to 1 MiB");
    const fr = new FileReader();
    fr.onload = async () => {
      await chrome.storage.session.set({
        upload: {
          origin: u.origin,
          name: f.name,
          mime: f.type,
          data: fr.result.split(",")[1],
          expires: $("sessionUpload").checked ? Number.MAX_SAFE_INTEGER : Date.now()+300000,
        },
      });
      $("status").textContent =
        "Approved " + f.name + " for " + u.origin + " (one use)";
    };
    fr.readAsDataURL(f);
  } catch (e) {
    $("status").textContent = e.message;
  }
};

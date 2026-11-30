(function () {
  const button = document.getElementById('openExhibitorDetails');
  if (!button) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'exhibitorDetailsDialog';
  dialog.setAttribute('aria-labelledby', 'exhibitorDetailsTitle');
  dialog.style.cssText = 'width:min(850px,calc(100% - 28px));max-height:90vh;overflow:auto;border:1px solid var(--line);border-radius:16px;padding:24px;background:var(--surface);color:var(--ink)';
  dialog.innerHTML = `<h2 id="exhibitorDetailsTitle" style="font-size:28px;margin-bottom:12px">Exhibitor details and files</h2>
    <p style="margin-bottom:20px">Submit your company profile, exhibitor names and artwork. Each file must be no larger than 8 MB. Files are available to the organiser in admin.</p>
    <form id="exhibitorDetailsForm" class="form" enctype="multipart/form-data">
      <label>Company name<input name="company" required maxlength="255" autocomplete="organization"></label>
      <label>Contact person<input name="full_name" required maxlength="255" autocomplete="name"></label>
      <label>Mobile number<input name="phone" type="tel" required autocomplete="tel"></label>
      <label class="full">Company profile (up to 150 words)<textarea name="company_profile" required maxlength="3000" rows="4"></textarea></label>
      <label class="full">Exhibitor pass names, one per line (up to 3)<textarea name="pass_names" required maxlength="1000" rows="3"></textarea></label>
      <label>Power required?<select name="needs_power" required><option value="">Select</option><option value="no">No</option><option value="yes">Yes</option></select></label>
      <label>Screen required?<select name="needs_screen" required><option value="">Select</option><option value="no">No</option><option value="yes">Yes</option></select></label>
      <label>Backdrop artwork (PDF)<input name="backdrop_pdf" type="file" accept="application/pdf" required></label>
      <label>Social media artwork (PNG/JPEG)<input name="social_artwork" type="file" accept="image/png,image/jpeg" required></label>
      <label>Catalogue advertising image (PNG)<input name="catalogue_ad" type="file" accept="image/png" required></label>
      <label>Owner/founder photograph (PNG)<input name="owner_photo" type="file" accept="image/png" required></label>
      <label>Company logo (PDF)<input name="logo_pdf" type="file" accept="application/pdf" required></label>
      <label>Company logo (PNG)<input name="logo_png" type="file" accept="image/png" required></label>
      <label class="full">Additional requirements<textarea name="notes" maxlength="2000" rows="3"></textarea></label>
      <p class="full" role="status" id="exhibitorSubmitStatus"></p>
      <div class="co-actions full"><button type="button" class="btn btn-ghost" id="closeExhibitorDetails">Close</button><button type="submit" class="btn btn-red">Submit details and files</button></div>
    </form>`;
  document.body.appendChild(dialog);
  let busy = false;
  button.addEventListener('click', () => dialog.showModal());
  document.getElementById('closeExhibitorDetails').addEventListener('click', () => { if (!busy) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  document.getElementById('exhibitorDetailsForm').addEventListener('submit', async event => {
    event.preventDefault(); if (busy) return;
    const form = event.currentTarget;
    const status = document.getElementById('exhibitorSubmitStatus');
    if ([...form.querySelectorAll('input[type=file]')].some(input => input.files[0]?.size > 8 * 1024 * 1024)) { status.textContent = 'Each file must be no larger than 8 MB.'; return; }
    const data = new FormData(form);
    busy = true; status.textContent = 'Uploading your details and files…';
    form.querySelectorAll('button').forEach(control => control.disabled = true);
    try {
      const response = await fetch('/api/public/service-provider/checklist', { method: 'POST', body: data });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to submit. Please try again.');
      status.textContent = 'Your details and files have been submitted. Reference: ' + result.reference;
      form.reset();
    } catch (error) { status.textContent = error.message; }
    finally { busy = false; form.querySelectorAll('button').forEach(control => control.disabled = false); }
  });
})();

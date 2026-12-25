const APP_VERSION = '1.2.0';

function buildFooterVersion() {
	const version = document.createElement('span');
	version.className = 'version';
	version.textContent = `v${APP_VERSION}`;
	return version;
}

(function () {
	if (typeof dylenEditorHost !== 'undefined') return;
	const footers = document.querySelectorAll('footer');
	if (footers.length > 0) {
		footers.forEach((existing) => {
			const target = existing.querySelector('p') || existing;
			if (target.textContent.trim()) {
				target.appendChild(document.createTextNode(' · '));
			}
			target.appendChild(buildFooterVersion());
		});
		return;
	}

	const f = document.createElement('footer');
	f.id = 'app-footer';
	f.appendChild(buildFooterVersion());
	document.body.appendChild(f);
})();

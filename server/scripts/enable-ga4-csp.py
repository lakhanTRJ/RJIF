from pathlib import Path
from datetime import datetime, timezone
import re
import shutil
import subprocess

SITE = Path('/etc/apache2/sites-available/retailjewellerindiaforum.com.conf')
ADDITIONS = {
    'script-src': ['https://www.googletagmanager.com'],
    'connect-src': ['https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://www.googletagmanager.com'],
    'img-src': ['https://*.google-analytics.com', 'https://www.googletagmanager.com'],
}

def updated_config(original):
    pattern = re.compile(r'(^[ \t]*Header\s+(?:always\s+)?set\s+Content-Security-Policy\s+")([^"\n]+)("[^\n]*$)', re.M)
    matches = list(pattern.finditer(original))
    if len(matches) != 1:
        raise ValueError('Expected exactly one existing CSP in the RJIF site file. Nothing changed.')
    match = matches[0]
    directives = [part.strip().split() for part in match.group(2).split(';') if part.strip()]
    for name, sources in ADDITIONS.items():
        found = [parts for parts in directives if parts[0] == name]
        if len(found) != 1:
            raise ValueError('Required CSP directive missing or duplicated: ' + name)
        for source in sources:
            if source not in found[0]:
                found[0].append(source)
    for parts in directives:
        if parts[0] == 'script-src-elem' and 'https://www.googletagmanager.com' not in parts:
            parts.append('https://www.googletagmanager.com')
    policy = '; '.join(' '.join(parts) for parts in directives)
    return original[:match.start(2)] + policy + original[match.end(2):]

def main():
    original = SITE.read_text(encoding='utf-8')
    updated = updated_config(original)
    if updated == original:
        print('GA4 CSP sources already present. No file change needed.')
        subprocess.run(['apache2ctl', 'configtest'], check=True)
        return
    backup = SITE.with_name(SITE.name + '.before-ga4-' + datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S'))
    shutil.copy2(SITE, backup)
    try:
        SITE.write_text(updated, encoding='utf-8')
        subprocess.run(['apache2ctl', 'configtest'], check=True)
    except BaseException:
        shutil.copy2(backup, SITE)
        print('Original RJIF configuration restored. Apache was not reloaded.')
        raise
    print('RJIF CSP updated. Backup: ' + str(backup))
    print('Gemgold and global Apache configuration files were not modified.')

if __name__ == '__main__':
    main()

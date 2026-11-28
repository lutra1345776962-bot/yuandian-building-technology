const login = new URL('../', location.href);
if (location.hash.startsWith('#/')) login.hash = location.hash;
location.replace(login);

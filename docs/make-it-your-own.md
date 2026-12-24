# Make it your own

Everything between forking The Snug and your own family sitting down at it. Allow an evening, most of it for the server.

## 1. Get it running on your computer

You need Node 22.18 or newer.

```sh
git clone https://github.com/YOUR-GITHUB-NAME/the-snug.git
cd the-snug
npm ci
npm run check
npm start
```

`npm run check` should finish with no failures. `npm start` prints a link for phones on your Wi-Fi, and a one-time owner link.

## 2. Put your own name over the door

| Change | Where |
|---|---|
| The line and logo at the foot of each page | `apps/web/src/ui/Brand.tsx`, `apps/web/brand/geek-with-the-peak.png` |
| The app icon, and the browser tab's | `apps/web/brand/icon.svg` and `icon-small.svg` |
| The name on a phone's home screen | `apps/web/public/manifest.webmanifest` and `apps/web/index.html` |
| Colours | the top of `apps/web/src/styles.css` |
| This repo's front page | `README.md`, `docs/images/` |

The code is under the MIT licence, but the cap, the caricature and the name belong to Geek with the Peak and aren't part of it, so
please use your own. After changing an icon, make every size
from it:

```sh
npx playwright install chromium   # once
node scripts/make-icons.ts
```

If you replace `icon.svg` with a drawing of a different shape, the script stops and shows you the one line to change, which
makes the smaller Android version.

## 3. Say what is yours

None of these files goes into git.

| File | Copy it from | What's in it |
|---|---|---|
| `deploy/helm/the-snug/my-values.yaml` | `my-values.example.yaml` beside it | Your address, image and proxies |
| `infra/terraform.tfvars` | `terraform.tfvars.example` beside it | Your domain and alarm email, for AWS only |
| `apps/web/voice/` | nothing: see step 4 | The coach's voice |

There are no passwords or keys to set. People sign in with invite links, and the server makes the first one itself.

## 4. The coach's voice (optional)

Without recordings the coach uses the phone's own voice, and everything works. A real voice is personal, so this repo
doesn't include one. To make your own, you need a command that turns a text file into an MP3:

```sh
SNUG_NARRATE="python3 /path/to/your-tool.py" node scripts/record-voice.ts
```

It's called with `--in words.txt --out clip.mp3`, once for each sentence. The clips go into the image you build, so **keep that
image private** if the voice is a real person's.

## 5. Put it somewhere

| | Kubernetes | One AWS server |
|---|---|---|
| Good if | you have a cluster at home, or want to learn | you want it working by teatime |
| You need | a cluster with Traefik, cert-manager and storage; port 443 open to it | an AWS account with your domain in Route 53 |
| Costs | your electricity | about $7 a month plus VAT |
| Follow | [the tutorial](kubernetes/tutorial.md) | [Run it for your family](run-your-own.md) |

Practise first. `deploy/rehearse.sh` builds the image and tries the whole Kubernetes installation in a throwaway cluster
on your computer. It needs Docker, kind, kubectl and Helm.

## 6. Before you invite anyone

- **Open the owner link at once.** Whoever opens it first owns the server.
- **Tell people that you could read their messages.** They aren't locked end to end.
- **Know what's open to everyone.** Anyone with your address can see the welcome page and play alone against the computer.
  Groups, people and chat need an invite, and your approval.
- **Take a copy of the database off the server** now and then. It holds everybody's messages, so treat it as private.
- **Check the rules where you live** on running a service where people send each other messages, before going beyond your
  own family.

## 7. Keep up

GitHub runs four checks on each pull request: types and tests on two versions of Node, the browser tests, the AWS server's
set-up and the Kubernetes rehearsal. None needs a secret, so they work in a fork, once you switch on **Actions** there. Pushes
are checked only on the branch named at the top of `.github/workflows/ci.yml`: change it if yours has another name.

To take in later changes:

```sh
git remote add upstream https://github.com/allthingsclowd/the-snug.git
git fetch upstream
git merge upstream/HEAD
```

If the last line fails, run `git remote set-head upstream --auto` first.

# Nekomamire

English | [日本語](README.ja.md)

![Cats relaxing in the living room](docs/screenshots/room.en.webp)

Nekomamire ("covered in cats") is a simulator that follows the coats and families of cats for 20 years. Choose the sex and coat of your first cats, and they settle into the cat apartments, where kittens are born according to real genetics. It works on a computer and on a phone held upright.

<table>
  <tr>
    <td><img src="docs/screenshots/setup.en.webp" alt="Choosing the first cats"></td>
    <td><img src="docs/screenshots/tree.en.webp" alt="Family tree with a picture of each cat"></td>
    <td rowspan="2" width="27%"><img src="docs/screenshots/phone.en.webp" alt="Playing on a phone"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/stats.en.webp" alt="Stats by coat, sex and age"></td>
    <td>Top left: choosing your first cats<br>Top right: family tree<br>Bottom left: stats<br>Far right: on a phone</td>
  </tr>
</table>

The game appears in Japanese if your browser is set to Japanese, and in English otherwise.

<img src="docs/screenshots/photo.webp" width="60%" alt="A photo taken in the game">

A photo taken in the game

## How to play

1. Choose your first cats. Three or more pairs are recommended.
2. Set the speed of time, from 1 month = 1 day (20 years take about 240 days) to 1 year = 1 minute (20 years take about 20 minutes). You can change it later from the menu.
3. Press "Start with these cats".
4. After 20 years, you can see the number of cats by coat, sex and age, how the coats changed, rare cats, and family trees.

- Move between rooms by swiping, with the arrows, through the doors, or from the floor map.
- Cats climb onto sofas, cat towers, wall shelves, beds and more. Senior cats use only low places, and kittens up to two months old stay on the floor.
- Until they are about six months old, kittens stay as close to their mother as they can. They follow when she walks away, and go with her when she changes rooms.
- Doors connect the rooms to the hallway, and stairs connect the floors.
- Walking cats go around other cats. Running cats sometimes bump into another cat and get a surprise.
- Every room has one litter box. Cats aged one month and older use it now and then, one at a time. They dig, do their business, cover it with litter and step out.
- Every room has a food bowl and a water bowl. Cats aged one month and older stop by now and then to eat or drink. The bowls never run out, so there is no need to refill them.
- Press a cat to see its name, genotype, parents and kittens. Press "Follow" to keep watching it as it moves between rooms.
- To rename a cat, press it and then "Rename" (up to 20 characters). You can also change back to its original name.
- To save a cat you love, press it and then "Add to favorites" (up to 200 cats). Favorites stay when you start over. Choose them under "Favorites" when you start a new game, and they begin a new life at age 1 with the same coat, markings and name. Family ties are not carried over. The full list is in the menu. It shows which room each favorite is in now if the cat lives in your current game, and you can press the room name to go there.
- You can take photos of your cats and rooms. Press a cat and then "Take a photo", and a portrait or landscape frame follows it. Drag the frame or use the arrow keys to move it, and press "Closer" or "Wider" to zoom. To photograph a whole room or hallway, press "Camera" at the bottom of the screen.
- Photos are PNG files, 2048 pixels on the long side. On a computer they are downloaded. On a phone you choose where to save them from the share menu (on iPhone and iPad, "Save Image" adds them to Photos). Photos are not kept in the game or in the cloud.
- The family tree shows ancestors above the selected cat and descendants below. Press a cat to put it at the center, and press "3 kittens" or similar to open or close a branch.
- Your cats are saved in the browser's localStorage automatically. Time keeps passing at the speed you chose while the page is closed, unless you paused it.
- You can export your cats to a file and open it again from the menu. Favorites are not included in the file.
- If you sign in with Google, you can see the same cats on other devices that use the same account. You can change the speed, pause, rename cats or start over from any of them, and the others catch up within about 30 seconds. Favorites are shared too. When you sign out, the cats and favorites saved to the cloud are removed from that device. You can also play without signing in.

## Rules for the cats

- Every cat lives through the whole 20 years. There is no limit on the number of cats, and a room is added for every 20.
- Cats can breed from age 1 until the day before they turn 12, and each female and male breeds only once in its life. After that, the cat is spayed or neutered.
- Couples stay together for life. A cat never looks for a new partner, even if its own retires first, and it snuggles only with its partner.
- Partners must be at least four degrees of kinship apart. First cousins are exactly four degrees apart, so they are allowed.
- A litter has 1 to 6 kittens, 3.5 on average.
- Males and females are equally likely. Nine genes decide the coat:

  - O: orange. On the X chromosome, so males inherit it only from their mother
  - KIT: dominant white, white spotting, or no white
  - A: stripes or no stripes
  - B: black, chocolate or cinnamon
  - D: dilution, which makes the color paler
  - Ti: ticked
  - Mc: mackerel or classic
  - C: pointed
  - I: silver

- Eye color and skin color are inherited too. Many genes are involved in real cats, so the game simplifies them to these four. The symbols are used only in this game.

  - Eye1 and Eye2: how dark the iris is. As the number of P copies rises, the eyes go from green to hazel, gold, amber and copper
  - Eb: a dominant gene that turns the eyes blue whatever the coat color. Very rare
  - Skin: how dark the nose, inner ears and paw pads are. The color itself comes from the coat genes (blackish on black cats, pink on orange cats and white feet)

- Odd eyes appear now and then in all-white cats, cats with a lot of white, and cats with Eb. The tendency is inherited, and whether it shows is decided for each cat. The odds are rough estimates (`eyesOf` in `src/render/skin.ts`).
- The pattern of a cat with white spotting, such as socks or patches, is an individual trait and not part of the genotype. The odds are rough estimates (`MARKINGS` in `src/render/skin.ts`).
- Male calicos are born very rarely, as XXY.
- The hidden genes of the first cats are drawn from rough frequency estimates (`FREQ` in `src/genetics/genotype.ts`).

## Development

```sh
npm install
npm run dev        # development server
npm test           # tests for genetics, breeding, rooms and saving
npm run test:e2e   # display and interaction tests on desktop and phone screens
npm run test:cloud # sign-in and cross-device saving tests (uses the Firebase emulators, needs Java 21 or later)
npm run build      # writes static files to dist/
```

Before running the display tests for the first time, run `npx playwright install chromium`.

### Google Tag Manager

Put a `config.js` in the project root with your ID as shown below, and the pages from `npm run dev` and `npm run build` will include the Google Tag Manager tag. If there is no `config.js`, or the ID can't be read, no tag is added. Git ignores `config.js`.

```js
const GTM_ID = 'GTM-XXXXXXX';
```

If the environment variable `GTM_ID` has a value, it takes priority over `config.js`.

### Google sign-in and saving across devices (Firebase)

Without this setup, the sign-in button doesn't appear and cats are saved only in the browser. To use it:

1. Create a project in the [Firebase console](https://console.firebase.google.com/) and register one web app.
2. In Authentication, enable Google sign-in, and add the domain of your site to the authorized domains under Settings.
3. Create a Firestore Database in production mode. Its location can't be changed later (Tokyo is `asia-northeast1`).
4. Write the web app's settings in `config.js`. For GitHub Pages, also add the same names and values to the repository's Variables.

   ```js
   const FIREBASE_API_KEY = '…';      // apiKey
   const FIREBASE_AUTH_DOMAIN = '…';  // authDomain
   const FIREBASE_PROJECT_ID = '…';   // projectId
   const FIREBASE_APP_ID = '…';       // appId
   ```

5. Deploy `firestore.rules`, which lets only the owner read and write their save and favorites. Nothing can be saved to the cloud until you do. Deploy it again whenever the file changes.

   ```sh
   npx firebase-tools@latest login
   npm run deploy:rules -- --project YOUR_PROJECT_ID
   ```

If any of these names has a value in the environment variables, the environment variables are used instead of `config.js`. If only some of the four are set, the build fails with an error.

- Each person has one document in Firestore, `saves/{uid}`. Favorites are kept separately in `favorites/{uid}`, and changes from each device are merged cat by cat (`src/cloud/favorites.ts`). People's names and email addresses are not saved.
- Growth and breeding are determined by the save itself, so devices stay in agreement as time passes. The save on other devices is replaced only when someone does something (`src/cloud/sync.ts`).
- A document can hold up to 1 MiB, or about 40,000 cats. Beyond that, the game tells you and keeps saving only in the browser.

### Publishing to GitHub Pages

When you push to `main`, `.github/workflows/deploy.yml` runs the tests, builds the site and publishes it to GitHub Pages.

- In the repository, set Settings → Pages → Source to "GitHub Actions".
- To include the Google Tag Manager tag, add `GTM_ID` under Settings → Secrets and variables → Actions → Variables. Without it, no tag is added.
- To use Google sign-in, add `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID` and `FIREBASE_APP_ID` in the same place.

### Display language

`index.html` picks the language from the browser settings. Text on the screen is written where it is used, in both languages, as `L('日本語', 'English')` (`src/i18n.ts`). In English, the cats' names are romanized.

### Design check page

Add `?debug` to the URL to open a page that shows every coat, pose and room (in each season).

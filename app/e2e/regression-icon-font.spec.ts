// Added after the study suite was frozen to cover the known Ionicons font bug
import { expect, test } from './fixtures';

test('loads the Ionicons font in the browser', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByPlaceholder('Email')).toBeVisible();

  const result = await page.evaluate(async () => {
    const iconFaces: FontFace[] = [];

    document.fonts.forEach((face) => {
      if (face.family.replace(/^['"]|['"]$/g, '') === 'Ionicons') {
        iconFaces.push(face);
      }
    });

    const [face] = iconFaces;
    if (!face) {
      return { status: 'missing', error: 'The app did not register Ionicons' };
    }

    try {
      await face.load();
      return { status: face.status, error: null };
    } catch (error) {
      return { status: face.status, error: String(error) };
    }
  });

  expect(result).toEqual({ status: 'loaded', error: null });
});

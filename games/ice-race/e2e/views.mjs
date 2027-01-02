/** The fixed cameras of the scenery pictures. The speed check uses the same ones, so a slow view can be looked at. */
import { COURSES, courseOf, tryOut } from '../src/sim/courses.ts';

tryOut();
/** The names of all courses, for the option --course. Trials need a build that has them, see the README. */
export const courses = COURSES.map((c) => c.id);

/** The size of every picture, and the time in the world at which it is taken. */
export const [width, height] = (process.env.SIZE ?? '1920x1080').split('x').map(Number), time = 12;

/** All views of a course: [name, position, target, field of view]. They do not depend on frame rate or driving. */
export function viewsOf(course) {
  const { LENGTH, pointAt, bank, snow } = courseOf(course);
  const point = (fraction, offset, y) => { const p = pointAt(fraction * LENGTH, offset); return [p.x, y + (snow?.height(p.x, p.z) ?? 0), p.z]; };
  const shore = (fraction, side, inland) => side * (bank(fraction * LENGTH, side).edge + inland);
  // Locations are in track fractions and offsets: camera, offset, height, what it looks at, offset, height, field of view.
  const cases = course === 'passage' ? [
    ['01-start', .965, 0, 3.5, .08, 0, 7, 62],
    ['02-stern', .04, -7, 3.5, .09, -2, 9, 66],
    ['03-along-the-side', .1, 16, 3.5, .17, 15, 6, 68],
    ['04-ahead-of-the-bow', .235, 9, 4, .19, 0, 9, 62],
    ['05-into-the-passage', .3, 0, 3.5, .345, 0, 1.5, 68],
    ['06-drifting-floe', .372, -4, 3, .39, 1, .5, 62],
    ['07-first-bend', .43, 0, 3.5, .48, 0, 1.5, 68],
    ['08-ramp', .525, -3, 3, .548, 2, 1, 64],
    ['09-far-end', .575, 0, 3.5, .62, 0, 2, 68],
    ['10-ship-across-the-ice', .71, -6, 4, .14, 0, 8, 50],
    ['11-towards-the-night', .765, 0, 3.5, .82, 0, 5, 68],
    ['12-last-bend', .88, 0, 3.5, .93, 0, 2, 66],
    ['13-above', .99, -10, 46, .16, 0, 0, 60],
    ['14-sky-behind', .13, -18, 4, .02, -10, 22, 74],
  ] : course === 'fjell' ? [
    ['01-start', .965, 0, 2.6, .02, 0, 2, 64],
    ['02-village', .985, -7, 3, .03, shore(.03,1,20), 3, 66],
    ['03-lake', .075, 0, 2.6, .14, 0, 1, 64],
    ['04-ice-near', .11, -2, 1.3, .125, 3, 0, 58],
    ['05-climb', .23, 0, 2.6, .3, 0, 1, 64],
    ['06-hairpin', .335, -6, 3, .39, 0, 2, 64],
    ['07-valley', .45, 0, 2.6, .52, 0, 2, 66],
    ['08-top', .575, -5, 3, .61, shore(.61,-1,10), 3, 62],
    ['09-view-down', .64, 2, 4, .74, 0, 0, 68],
    ['10-snow-near', .5, 9, 1.1, .507, 4, .1, 55],
    ['11-descent', .74, 0, 2.6, .8, 0, 1, 64],
    ['12-last-bends', .87, 0, 2.6, .93, 0, 1, 66],
    ['13-above', .93, 0, 38, .1, 0, 0, 62],
    ['14-tracks', .985, 0, 1.5, .0, 0, .1, 58],
  ] : course === 'harbour' ? [
    ['01-start', .955, 0, 3.5, .02, 0, 4, 64],
    ['02-village', .985, -9, 5, .03, shore(.03,1,20), 4, 66],
    ['03-freight-quay', .015, 8, 4, .05, shore(.05,-1,6), 3, 60],
    ['04-trawler', .06, -2, 3.5, .106, 14, 5, 62],
    ['05-first-corner', .15, 0, 3.5, .21, 2, 2, 68],
    ['06-cabins', .2, -4, 3.5, .235, shore(.235,1,8), 3, 58],
    ['07-jetty', .275, 0, 3.5, .313, 10, 1.5, 64],
    ['08-middle-quays', .37, 0, 3.5, .43, 0, 2, 68],
    ['09-open-side', .46, -3, 4, .52, 4, 3, 68],
    ['10-lighthouse', .455, -8, 3.5, .49, shore(.49,1,18), 7, 58],
    ['11-pier', .585, 0, 3.5, .62, 8, 2, 66],
    ['12-fish-racks', .7, 2, 3.5, .732, shore(.732,1,5), 3, 58],
    ['13-last-jetty', .775, 0, 3.5, .82, 4, 2, 68],
    ['14-above', .93, -4, 34, .06, 4, 0, 62],
  ] : course === 'slalom' ? [
    ['01-start', .955, 0, 3.6, .02, 0, 3, 64],
    ['02-surf', .06, -3, 3.6, .14, 0, 2, 66],
    ['03-first-bend', .14, 0, 3.6, .22, 4, 3, 66],
    ['04-jackup-wide', .2, 4, 3.6, .3, 0, 12, 68],
    ['05-under-jackup', .265, 0, 3.6, .33, 0, 9, 72],
    ['06-against-the-sea', .36, 0, 3.6, .42, 2, 2, 66],
    ['07-wellheads', .43, 0, 3.8, .52, 0, 8, 62],
    ['08-between-wellheads', .515, 3, 3.6, .57, 0, 7, 66],
    ['09-towards-gravity', .7, 0, 3.8, .8, 0, 16, 68],
    ['10-under-gravity', .775, 0, 3.6, .84, 0, 9, 74],
    ['11-out-of-gravity', .86, 0, 3.6, .93, 0, 3, 64],
    ['12-ships', .1, 12, 5, .13, -60, 6, 66],
    ['13-above-start', .9, -10, 40, .08, 10, 0, 64],
    ['14-above-gravity', .7, 34, 30, .82, 0, 8, 62],
    ['15-above-jackup', .2, 34, 34, .31, 0, 6, 62],
  ] : [
    ['01-village-wide', .073, 0, 3.5, .115, shore(.115,-1,8), 3, 64],
    ['02-village-harbour', .118, 5, 3.5, .118, shore(.118,-1,4), 2.5, 58],
    ['03-village-houses', .136, -4, 4, .136, shore(.136,-1,11), 4, 52],
    ['04-glacier-front', .325, 4, 4, .325, shore(.325,-1,3), 9, 64],
    ['05-basalt-wide', .443, -3, 3.5, .468, shore(.468,1,7), 5, 65],
    ['06-basalt-detail', .468, -5, 4, .468, shore(.468,1,9), 5, 56],
    ['07-dark-cliffs', .555, 3, 4, .555, shore(.555,-1,4), 8, 65],
    ['08-ice-tunnel', .681, 0, 3.5, .706, 0, 4, 65],
    ['09-shipwreck', .774, 5, 4, .79, shore(.79,-1,11), 5, 64],
    ['10-walruses', .888, -2, 3, .888, shore(.888,-1,4), 1.5, 52],
    ['11-lighthouse', .923, 3, 3.5, .945, shore(.945,-1,11), 7, 64],
    ['12-open-channel', .835, 0, 3.5, .87, 0, 1, 68],
    // The original village camera remains a matched historical view. The extra view avoids the ramp at .07.
    ['13-village-clear', .088, 3, 4.2, .125, shore(.125,-1,8), 3, 65],
    ['14-walrus-detail', .888, -8, 2.8, .888, shore(.888,-1,4), 1.5, 43],
    ['15-shipwreck-detail', .79, -4, 4.1, .79, shore(.79,-1,11), 4.8, 52],
    ['16-glacier-along', .283, 3, 3.5, .335, shore(.335,-1,2), 7, 64],
    // After both parts of the glacier have come down.
    ['17-glacier-fallen', .325, 4, 4, .325, shore(.325,-1,3), 9, 64, [30, 30]],
  ];
  return cases.map(([id, at, offset, y, aim, aimOffset, aimY, fov, collapses]) => ({ id, position: point(at, offset, y), target: point(aim, aimOffset, aimY), fov, ...(collapses ? { collapses } : {}) }));
}
/** The views whose names begin with one of these words, or all. Stops the script when there is none. */
export function choose(views, only) {
  const wanted = typeof only === 'string' ? views.filter(({ id }) => only.split(',').some((w) => w && id.startsWith(w))) : views;
  if (!wanted.length) { console.error('No such view: ' + only); process.exit(2); }
  return wanted;
}

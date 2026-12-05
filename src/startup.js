// Only race operations that cannot mutate the live scene after the deadline.
export function optionalResource(promise, ms, disposeLate) {
  return new Promise((resolve, reject) => {
    let expired = false;
    const timer = setTimeout(() => { expired = true; resolve(null); }, ms);
    promise.then(value => {
      clearTimeout(timer);
      if (expired) disposeLate?.(value);
      else resolve(value);
    }, error => { clearTimeout(timer); reject(error); });
  });
}

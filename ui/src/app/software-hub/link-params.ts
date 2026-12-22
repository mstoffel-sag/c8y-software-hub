import { DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';

/**
 * Applies the query parameters of a link to the page, now and when a later link opens the same page,
 * then drops them from the address: the platform's tabs would carry them over to the other tabs.
 * Returns the function that starts it; call it in ngOnInit.
 */
export function onLinkParams(apply: (params: ParamMap) => void): () => void {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  const destroyRef = inject(DestroyRef);
  return () =>
    route.queryParamMap.pipe(takeUntilDestroyed(destroyRef)).subscribe((params) => {
      if (!params.keys.length) return;
      apply(params);
      // After the current navigation, which would otherwise be cancelled.
      setTimeout(() => {
        if (!destroyRef.destroyed) router.navigate([], { relativeTo: route, queryParams: {}, replaceUrl: true });
      });
    });
}

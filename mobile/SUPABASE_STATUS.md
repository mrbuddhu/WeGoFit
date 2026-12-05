# Supabase status — existing backend adaptation, candidate17

Supersedes the earlier Supabase-first hold report. The user authorized using the existing backend to prepare the source for build. App source commit `81515aec07025bc39daf47459c3a81748d492aa8`; see BUILD_READINESS.md for exact checks and limits.

The actual client project is https://yswkyjfsxsbmshliphet.supabase.co. Its supplied public key is valid. A read-only schema inventory previously confirmed deployed table columns; fresh zero-row requests for profiles,food_logs,exercise_logs,water_logs,weight_logs,sleep_logs,meal_plans,challenge_progress all returned200. No write-policy or data-isolation pass is inferred.

Personal synchronization now uses those existing tables instead of missing wegofit_sync_pull/read/apply. Challenge joins now use challenge_progress instead of missing challenge_participants. This removes those missing-contract dependencies from the active personal sync and join paths without changing production schema. Durable queue/replay/conflict tests pass with doubles.

Missing coach export/award and delete_user contracts remain unresolved. Existing column limitations keep custom water-goal/avatar preferences local and limit fresh-device workout duration restoration to whole minutes. Deployed RLS, privileged server operations, payments, email and sensor/background features still require verification/implementation. Private credentials have not been embedded in the app. Client owner must rotate exposed privileged keys.

The unrelated connected Supabase project was not used or modified. No new build has been submitted; candidate17 is prepared for EAS preview compilation, not handover certified.

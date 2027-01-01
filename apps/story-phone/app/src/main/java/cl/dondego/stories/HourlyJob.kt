package cl.dondego.stories

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context

/** Asks the site for stories every hour, and so lets it know the phone is there. */
class HourlyJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        val service = StoryService.running ?: return false
        service.check { jobFinished(params, false) }
        return true
    }

    override fun onStopJob(params: JobParameters) = false

    companion object {
        private const val ID = 1
        private const val HOUR = 3_600_000L

        fun schedule(context: Context) {
            val jobs = context.getSystemService(JobScheduler::class.java)
            if (jobs.getPendingJob(ID) != null) return
            jobs.schedule(
                JobInfo.Builder(ID, ComponentName(context, HourlyJob::class.java))
                    .setPeriodic(HOUR)
                    .setPersisted(true)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .build(),
            )
        }
    }
}

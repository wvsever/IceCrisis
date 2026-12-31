import math
import unittest
from joint_metrics import JointMotion, new_joint_budget, rotation_vector


def q(angle):
    return (math.cos(angle/2), 0, math.sin(angle/2), 0)


class JointTests(unittest.TestCase):
    def measure(self, angles, budget=None):
        d = JointMotion([("rig","twist")],len(angles),len(angles)-1,
                        new_joint_budget() if budget is None else budget)
        for i,a in enumerate(angles):
            d.observe([q(a) if isinstance(a,(float,int)) else a],i)
        return d.finish()

    def test_constant_and_antipodal(self):
        result = self.measure([q(0), tuple(-x for x in q(0)), q(0)])
        self.assertEqual(result["maxJointRotationStepRadians"],0)
        self.assertEqual(result["loopJointAngularVelocityDeltaRadiansPerSecond"],0)

    def test_twist_and_velocity_reversal(self):
        result = self.measure([0,math.pi/2,0])
        self.assertAlmostEqual(result["maxJointExcursionRadians"],math.pi/2)
        self.assertAlmostEqual(result["maxJointAngularAccelerationRadiansPerSecondSquared"],math.pi)
        self.assertAlmostEqual(result["loopJointAngularVelocityDeltaRadiansPerSecond"],math.pi)
        self.assertAlmostEqual(result["loopJointOrientationDeltaRadians"],0)
        self.assertEqual(result["witnesses"]["maxJointExcursionRadians"]["bone"],"twist")

    def test_nonclosing_loop(self):
        result = self.measure([0,.2,.4])
        self.assertAlmostEqual(result["loopJointOrientationDeltaRadians"],.4)
        self.assertAlmostEqual(result["loopJointAngularVelocityDeltaRadiansPerSecond"],0)

    def test_shortest_arc(self):
        self.assertAlmostEqual(math.hypot(*rotation_vector(q(math.radians(179)),q(math.radians(-179)))),math.radians(2))

    def test_invalid_budget_and_incomplete(self):
        for result in (self.measure([0, (0,0,0,0), 0]),
                       self.measure([0,1,0],{"jointSamplesRemaining":2})):
            self.assertEqual(result["status"],"unmeasured")
            self.assertNotIn("maxJointExcursionRadians",result)
        d=JointMotion([("rig","bone")],3,2,new_joint_budget())
        d.observe([q(0)],0)
        self.assertEqual(d.finish()["reason"],"incomplete-samples")


if __name__ == "__main__":
    unittest.main()

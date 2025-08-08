const express = require('express');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const { auth, requireRole } = require('../middleware/auth');

const router = express.Router();

// Get assignments
router.get('/', auth, async (req, res) => {
  try {
    let query = {};
    
    if (req.user.role === 'teacher') {
      query.teacher = req.user._id;
    } else if (req.user.role === 'student') {
      query.class = req.user.class;
      query.isActive = true;
    }

    const assignments = await Assignment.find(query)
      .populate('teacher', 'firstName lastName')
      .sort({ createdAt: -1 });

    res.json(assignments);
  } catch (error) {
    console.error('Get assignments error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get specific assignment
router.get('/:id', auth, async (req, res) => {
  try {
    const assignment = await Assignment.findById(req.params.id)
      .populate('teacher', 'firstName lastName');

    if (!assignment) {
      return res.status(404).json({ message: 'Assignment not found' });
    }

    // Check permissions
    if (req.user.role === 'student' && (assignment.class !== req.user.class || !assignment.isActive)) {
      return res.status(403).json({ message: 'Access denied' });
    } else if (req.user.role === 'teacher' && assignment.teacher.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }

    res.json(assignment);
  } catch (error) {
    console.error('Get assignment error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Create assignment (Teachers only)
router.post('/', auth, requireRole(['teacher']), async (req, res) => {
  try {
    const {
      title,
      description,
      subject,
      class: assignmentClass,
      dueDate,
      maxMarks,
      instructions
    } = req.body;

    const assignment = new Assignment({
      title,
      description,
      subject,
      class: assignmentClass,
      teacher: req.user._id,
      dueDate: new Date(dueDate),
      maxMarks,
      instructions
    });

    await assignment.save();
    await assignment.populate('teacher', 'firstName lastName');

    res.status(201).json({
      message: 'Assignment created successfully',
      assignment
    });
  } catch (error) {
    console.error('Create assignment error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Submit assignment (Students only)
router.post('/:id/submit', auth, requireRole(['student']), async (req, res) => {
  try {
    const { content } = req.body;
    const assignmentId = req.params.id;

    const assignment = await Assignment.findById(assignmentId);
    if (!assignment) {
      return res.status(404).json({ message: 'Assignment not found' });
    }

    if (assignment.class !== req.user.class || !assignment.isActive) {
      return res.status(403).json({ message: 'Access denied' });
    }

    // Check if already submitted
    const existingSubmission = await AssignmentSubmission.findOne({
      assignment: assignmentId,
      student: req.user._id
    });

    if (existingSubmission) {
      return res.status(400).json({ message: 'Assignment already submitted' });
    }

    const isLate = new Date() > assignment.dueDate;

    const submission = new AssignmentSubmission({
      assignment: assignmentId,
      student: req.user._id,
      content,
      isLate
    });

    await submission.save();

    res.json({
      message: 'Assignment submitted successfully',
      submission: {
        id: submission._id,
        submittedAt: submission.submittedAt,
        isLate: submission.isLate
      }
    });
  } catch (error) {
    console.error('Submit assignment error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get assignment submissions (Teachers and Admins)
router.get('/:id/submissions', auth, requireRole(['teacher', 'admin']), async (req, res) => {
  try {
    const assignmentId = req.params.id;
    
    const assignment = await Assignment.findById(assignmentId);
    if (!assignment) {
      return res.status(404).json({ message: 'Assignment not found' });
    }

    if (req.user.role === 'teacher' && assignment.teacher.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const submissions = await AssignmentSubmission.find({ assignment: assignmentId })
      .populate('student', 'firstName lastName studentId')
      .sort({ submittedAt: -1 });

    res.json(submissions);
  } catch (error) {
    console.error('Get assignment submissions error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Grade assignment submission (Teachers only)
router.put('/submissions/:id/grade', auth, requireRole(['teacher']), async (req, res) => {
  try {
    const { score, feedback } = req.body;
    const submissionId = req.params.id;

    const submission = await AssignmentSubmission.findById(submissionId)
      .populate({
        path: 'assignment',
        populate: {
          path: 'teacher',
          select: '_id'
        }
      });

    if (!submission) {
      return res.status(404).json({ message: 'Submission not found' });
    }

    if (submission.assignment.teacher._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }

    submission.score = score;
    submission.feedback = feedback;
    submission.status = 'graded';
    submission.gradedAt = new Date();

    await submission.save();

    res.json({
      message: 'Assignment graded successfully',
      submission
    });
  } catch (error) {
    console.error('Grade assignment error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;